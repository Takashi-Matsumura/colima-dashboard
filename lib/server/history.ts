/**
 * ディスク使用量履歴の永続化 (JSONL)。枯渇予測 (lib/forecast.ts) の入力になる。
 *
 * 保存先は `.data/history.jsonl` (.gitignore 済み)。dev サーバーが常駐 cron を
 * 持たないため、「ダッシュボードを開いて /api/vm/disk がポーリングされている
 * 間だけサンプルが貯まる」という割り切り — UI 側でサンプル数と観測期間を
 * 明示することで、この制約をユーザーに伝える。
 */
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HistorySample } from "@/lib/types";

const THROTTLE_MS = 5 * 60 * 1000; // 5分に1サンプル
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90日
const MAX_LINES = 30_000; // 90日 × 5分間隔(288/日) を大きく上回る安全側の上限
const TRIM_EVERY_N_APPENDS = 200;

const STATE_KEY = Symbol.for("colima-dashboard.history");

type State = { lastRecordedAt: number; appendsSinceTrim: number };

function state(): State {
  const g = globalThis as unknown as Record<symbol, State | undefined>;
  if (!g[STATE_KEY]) g[STATE_KEY] = { lastRecordedAt: 0, appendsSinceTrim: 0 };
  return g[STATE_KEY]!;
}

function dataDir(): string {
  return join(process.cwd(), ".data");
}

function historyPath(): string {
  return join(dataDir(), "history.jsonl");
}

function parseLines(content: string): HistorySample[] {
  const out: HistorySample[] = [];
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as HistorySample);
    } catch {
      // 壊れた行は無視して残りを読み進める
    }
  }
  return out;
}

async function readRaw(): Promise<HistorySample[]> {
  try {
    const content = await readFile(historyPath(), "utf-8");
    return parseLines(content);
  } catch {
    return [];
  }
}

async function trim(): Promise<void> {
  const samples = await readRaw();
  const cutoff = Date.now() - RETENTION_MS;
  const kept = samples.filter((s) => new Date(s.t).getTime() >= cutoff).slice(-MAX_LINES);
  const body = kept.map((s) => JSON.stringify(s)).join("\n") + (kept.length > 0 ? "\n" : "");
  await writeFile(historyPath(), body, "utf-8");
}

/** 5分スロットルを適用しつつ1サンプルを追記する。呼び出し側 (vm/disk route) は
 * ポーリングのたびに呼んでよい — ほとんどの呼び出しはスロットルで即座に無視される。 */
export async function recordSample(sample: HistorySample): Promise<void> {
  const s = state();
  const now = Date.now();
  if (now - s.lastRecordedAt < THROTTLE_MS) return;
  s.lastRecordedAt = now;

  await mkdir(dataDir(), { recursive: true });
  await appendFile(historyPath(), `${JSON.stringify(sample)}\n`, "utf-8");

  s.appendsSinceTrim += 1;
  if (s.appendsSinceTrim >= TRIM_EVERY_N_APPENDS) {
    s.appendsSinceTrim = 0;
    await trim();
  }
}

export async function readHistory(): Promise<HistorySample[]> {
  return readRaw();
}
