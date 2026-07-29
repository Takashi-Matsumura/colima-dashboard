/**
 * VM 内のディスク使用量。`limactl shell -- df -P -k -T` を SSH 経由で実行する
 * (最も高価な経路: 0.5〜2秒)。concurrency=1 で直列化済み (commands.ts)。
 */
import type { UnavailableReason, VmDiskData, VmFilesystem } from "@/lib/types";
import { runCommand } from "./exec";
import { vmPreflight } from "./preflight";
import { DEFAULT_PROFILE } from "./paths";

export type VmDiskOutcome =
  | { kind: "ok"; data: VmDiskData }
  | { kind: "unavailable"; reason: UnavailableReason; hint?: string }
  | { kind: "error"; message: string };

// 期待するヘッダ: Filesystem  Type  1024-blocks  Used  Available  Capacity  Mounted on
// -P (POSIX: 折り返さない) + -T (Type列) を組み合わせた GNU df の出力を1行1レコードでパースする。
const DF_LINE = /^(\S+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(.+)$/;

function parseDf(stdout: string): VmFilesystem[] {
  const lines = stdout.split("\n").map((l) => l.trim()).filter(Boolean);
  const filesystems: VmFilesystem[] = [];
  for (const line of lines) {
    const m = line.match(DF_LINE);
    if (!m) continue; // ヘッダ行や崩れた行は無視 (df -T 非対応環境へのフォールバック的性質も兼ねる)
    const [, , fsType, blocks1k, usedBlocks, availBlocks, capacityPercent, mountPoint] = m;
    const totalBytes = Number(blocks1k) * 1024;
    const usedBytes = Number(usedBlocks) * 1024;
    const availBytes = Number(availBlocks) * 1024;
    filesystems.push({
      mountPoint,
      fsType,
      totalBytes,
      usedBytes,
      availBytes,
      usedPercent: Number(capacityPercent),
    });
  }
  return filesystems;
}

export async function buildVmDisk(profile: string = DEFAULT_PROFILE, signal?: AbortSignal): Promise<VmDiskOutcome> {
  const pre = await vmPreflight(profile);
  if (!pre.ok) return { kind: "unavailable", reason: pre.reason, hint: pre.hint };

  const outcome = await runCommand("vm.df", signal);
  if (!outcome.ok) return { kind: "unavailable", reason: "colima-not-installed" };

  const { result } = outcome;
  // spawn 自体に失敗した (SSH 接続不能等) 場合のみ真のエラー。
  // exit code が非0でも、一部のマウントポイントが読めているならそれを使う
  // (例: /var/lib/docker が一瞬アンマウント状態などの部分失敗を許容する)。
  if (!result.spawned) {
    return { kind: "unavailable", reason: "timeout", hint: "SSH 接続がタイムアウトしました。" };
  }

  const filesystems = parseDf(result.stdout);
  if (filesystems.length === 0) {
    return { kind: "error", message: result.stderr || "df の出力を解釈できませんでした" };
  }

  return { kind: "ok", data: { filesystems } };
}
