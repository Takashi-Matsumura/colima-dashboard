/**
 * `colima list --json` の実行とパース。
 *
 * 重要: `colima status --json` は VM 停止中に exit 1 で落ちることを実測で確認済み
 * — 状態取得には絶対に使わない。`colima list --json` は停止中でも exit 0 を返す。
 *
 * また `colima list --json` は **プロファイルごとに1行の NDJSON** を返す
 * (現在プロファイルが1つしかないので単一行に見えているだけ)。
 * `JSON.parse(stdout)` で一括パースすると、2プロファイル目ができた瞬間に壊れる。
 */
import { runCommand } from "./exec";

export type ColimaListEntry = {
  name: string;
  status: string;
  arch: string;
  cpus: number;
  memory: number;
  disk: number;
};

export type ColimaListOutcome =
  | { ok: true; profiles: ColimaListEntry[] }
  | { ok: false; reason: "colima-not-installed" | "error"; message?: string };

function isColimaListEntry(value: unknown): value is ColimaListEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.name === "string" &&
    typeof v.status === "string" &&
    typeof v.arch === "string" &&
    typeof v.cpus === "number" &&
    typeof v.memory === "number" &&
    typeof v.disk === "number"
  );
}

export async function listColimaProfiles(signal?: AbortSignal): Promise<ColimaListOutcome> {
  const outcome = await runCommand("colima.list", signal);
  if (!outcome.ok || !outcome.result.spawned) {
    return { ok: false, reason: "colima-not-installed" };
  }

  const { result } = outcome;
  const profiles: ColimaListEntry[] = [];
  for (const line of result.stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (isColimaListEntry(parsed)) profiles.push(parsed);
    } catch {
      // 1行のパース失敗は無視して残りの行を試す。
    }
  }

  // "No instance found" の場合など、行が拾えず exit も非0のケースのみ真のエラー扱い。
  if (profiles.length === 0 && result.exitCode !== 0) {
    return { ok: false, reason: "error", message: result.stderr || "colima list did not return usable output" };
  }

  return { ok: true, profiles };
}
