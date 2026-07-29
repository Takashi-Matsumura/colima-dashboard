/**
 * `limactl list --json` から静的な構成情報 (CPU/RAM/disk/vmType/mountType 等) を取り出す。
 * ほぼ変化しない情報なので呼び出し側で 60s TTL を掛ける想定。
 *
 * VM が停止していても limactl list はインスタンスの定義を返す
 * (docker.sock の有無で判定する起動状態とは独立)。
 */
import { readFile } from "node:fs/promises";
import type { ConfigData } from "@/lib/types";
import { runCommand } from "./exec";
import { colimaYamlPath, dockerSocketPath, limaInstanceName, DEFAULT_PROFILE } from "./paths";

export type LimaConfigOutcome =
  | { kind: "ok"; data: ConfigData }
  | { kind: "not-installed" }
  | { kind: "no-instance" }
  | { kind: "error"; message: string };

// limactl list --json の1行分。実際にはもっとフィールドが多いが、使う分だけ拾う。
type LimaListEntry = {
  name: string;
  hostname?: string;
  vmType?: string;
  arch: string;
  cpus: number;
  memory: number;
  disk: number;
  config?: {
    mountType?: string;
    portForwards?: Array<{ guestSocket?: string }>;
  };
};

function isLimaListEntry(value: unknown): value is LimaListEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.name === "string" && typeof v.arch === "string" && typeof v.cpus === "number";
}

function parseNdjson<T>(stdout: string, isEntry: (v: unknown) => v is T): T[] {
  const out: T[] = [];
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (isEntry(parsed)) out.push(parsed);
    } catch {
      // 1行のパース失敗は無視
    }
  }
  return out;
}

function detectRuntime(entry: LimaListEntry): string {
  const forwards = entry.config?.portForwards ?? [];
  if (forwards.some((f) => f.guestSocket === "/var/run/docker.sock")) return "docker";
  if (forwards.some((f) => f.guestSocket?.includes("containerd"))) return "containerd";
  return "unknown";
}

/**
 * colima.yaml から kubernetes.enabled だけを拾う簡易パーサ。
 * 汎用 YAML パーサを依存に足さない代わりに、この1フィールドに限定した
 * 正規表現抽出に留める (壊れやすい前提: 読めなければ false にフォールバック)。
 */
async function readKubernetesEnabled(profile: string): Promise<boolean> {
  try {
    const content = await readFile(colimaYamlPath(profile), "utf-8");
    const section = content.match(/^kubernetes:\n([\s\S]*?)(?:\n\S|\n$|$)/m);
    const scope = section ? section[1] : content;
    const match = scope.match(/^\s*enabled:\s*(true|false)\s*$/m);
    return match?.[1] === "true";
  } catch {
    return false;
  }
}

export async function buildLimaConfig(profile: string = DEFAULT_PROFILE, signal?: AbortSignal): Promise<LimaConfigOutcome> {
  const outcome = await runCommand("lima.list", signal);
  if (!outcome.ok || !outcome.result.spawned) {
    return { kind: "not-installed" };
  }

  const { result } = outcome;
  const entries = parseNdjson(result.stdout, isLimaListEntry);
  if (entries.length === 0) {
    if (result.exitCode !== 0) {
      return { kind: "error", message: result.stderr || "limactl list did not return usable output" };
    }
    return { kind: "no-instance" };
  }

  const instanceName = limaInstanceName(profile);
  const entry = entries.find((e) => e.name === instanceName);
  if (!entry) return { kind: "no-instance" };

  const kubernetesEnabled = await readKubernetesEnabled(profile);

  const data: ConfigData = {
    profile,
    vmType: entry.vmType ?? "unknown",
    arch: entry.arch,
    cpus: entry.cpus,
    memoryBytes: entry.memory,
    diskBytes: entry.disk,
    additionalDiskBytes: null, // datadisk の実サイズは /api/status 側 (colima list --json) が持つ
    runtime: detectRuntime(entry),
    mountType: entry.config?.mountType ?? "unknown",
    kubernetesEnabled,
    hostname: entry.hostname ?? instanceName,
    dockerSocketPath: dockerSocketPath(profile),
  };

  return { kind: "ok", data };
}
