/**
 * VM 操作 (start/stop/restart) のジョブレジストリ。
 *
 * colima start/stop/restart は 30〜150秒かかる本物の長時間処理なので、
 * execFile (完了を待って一括で結果を返す runCommand) ではなく
 * node:child_process.spawn で起動し、進捗ログを SSE でストリーミングする。
 *
 * globalThis + Symbol.for に registry を固定する (HMR でモジュールが
 * 再評価されても、実行中の ChildProcess への参照とログを失わないため)。
 * 同時実行は 1 ジョブまで (currentId によるロック)。
 */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type { ActionName, JobInfo, JobStatus } from "@/lib/types";
import type { CommandKey } from "./commands";
import { prepareCommand } from "./exec";

export type LogChunk = { stream: "stdout" | "stderr"; text: string; t: number };

export type JobEvent = { type: "log"; chunk: LogChunk } | { type: "status"; status: JobStatus };

type Listener = (event: JobEvent) => void;

type JobRecord = {
  id: string;
  action: ActionName;
  status: JobStatus;
  startedAt: string;
  finishedAt: string | null;
  logs: LogChunk[];
  listeners: Set<Listener>;
};

const REGISTRY_KEY = Symbol.for("colima-dashboard.jobs");

type Registry = { jobs: Map<string, JobRecord>; currentId: string | null };

function store(): Registry {
  const g = globalThis as unknown as Record<symbol, Registry | undefined>;
  if (!g[REGISTRY_KEY]) {
    g[REGISTRY_KEY] = { jobs: new Map(), currentId: null };
  }
  return g[REGISTRY_KEY]!;
}

const ACTION_COMMAND: Record<ActionName, CommandKey> = {
  start: "colima.start",
  stop: "colima.stop",
  restart: "colima.restart",
};

const MAX_LOG_ENTRIES = 2_000;
// ジョブ完了後もこの間はレジストリに残し、SSE の再接続に耐える。
const LOG_RETENTION_MS = 10 * 60 * 1000;

function toSummary(job: JobRecord): JobInfo {
  return { id: job.id, action: job.action, status: job.status, startedAt: job.startedAt, finishedAt: job.finishedAt };
}

function emit(job: JobRecord, event: JobEvent) {
  for (const listener of job.listeners) listener(event);
}

function appendLog(job: JobRecord, stream: LogChunk["stream"], text: string) {
  const chunk: LogChunk = { stream, text, t: Date.now() };
  job.logs.push(chunk);
  if (job.logs.length > MAX_LOG_ENTRIES) job.logs.splice(0, job.logs.length - MAX_LOG_ENTRIES);
  emit(job, { type: "log", chunk });
}

export function getCurrentJob(): JobInfo | null {
  const s = store();
  const job = s.currentId ? s.jobs.get(s.currentId) : undefined;
  return job ? toSummary(job) : null;
}

export function getJob(id: string): { summary: JobInfo; logs: LogChunk[] } | null {
  const job = store().jobs.get(id);
  return job ? { summary: toSummary(job), logs: job.logs } : null;
}

/** 戻り値の解除関数を呼ぶまで購読が続く。ジョブが存在しなければ null。 */
export function subscribeJob(id: string, listener: Listener): (() => void) | null {
  const job = store().jobs.get(id);
  if (!job) return null;
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

export type StartJobOutcome =
  | { ok: true; job: JobInfo }
  | { ok: false; reason: "already-running"; job: JobInfo }
  | { ok: false; reason: "binary-not-found" };

export async function startJob(action: ActionName): Promise<StartJobOutcome> {
  const s = store();
  if (s.currentId) {
    const running = s.jobs.get(s.currentId);
    if (running && running.status === "running") {
      return { ok: false, reason: "already-running", job: toSummary(running) };
    }
  }

  const prepared = await prepareCommand(ACTION_COMMAND[action]);
  if (!prepared) return { ok: false, reason: "binary-not-found" };

  const id = randomUUID();
  const job: JobRecord = {
    id,
    action,
    status: "running",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    logs: [],
    listeners: new Set(),
  };
  s.jobs.set(id, job);
  s.currentId = id;

  const child = spawn(prepared.bin, prepared.args as string[], { env: prepared.env });

  let killedByTimeout = false;
  const timeoutHandle = setTimeout(() => {
    killedByTimeout = true;
    appendLog(job, "stderr", "[colima-dashboard] タイムアウトのため強制終了しました\n");
    child.kill("SIGKILL");
  }, prepared.spec.timeoutMs);

  const finish = (status: JobStatus) => {
    clearTimeout(timeoutHandle);
    job.status = status;
    job.finishedAt = new Date().toISOString();
    if (s.currentId === id) s.currentId = null;
    emit(job, { type: "status", status });
    setTimeout(() => s.jobs.delete(id), LOG_RETENTION_MS);
  };

  child.stdout?.on("data", (chunk: Buffer) => appendLog(job, "stdout", chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => appendLog(job, "stderr", chunk.toString()));

  child.on("close", (code, signal) => {
    if (code === 0) finish("succeeded");
    else if (killedByTimeout) finish("failed");
    // 自分のタイムアウト以外の signal による終了 (dev サーバの再起動等で
    // 子プロセスが外部から中断された場合) は「中断された」として区別する。
    else if (signal) finish("aborted");
    else finish("failed");
  });

  child.on("error", () => {
    finish("failed");
  });

  return { ok: true, job: toSummary(job) };
}
