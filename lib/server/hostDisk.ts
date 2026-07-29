/**
 * ホスト側のディスク情報。fs.stat / fs.statfs のみで完結し、
 * サブプロセスを一切起動しない (層1・層2 は VM が停止中でも取得できる)。
 */
import { stat, statfs } from "node:fs/promises";
import type { DiskImageInfo } from "@/lib/types";
import { datadiskImagePath, dockerSocketPath, rootDiskImagePath } from "./paths";

export type HostFsInfo = {
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
};

/** ホストのルートファイルシステムの空き容量。
 * 注意: APFS の avail は purgeable 領域を含むため、実効値はこれより
 * 小さい可能性がある (UI 側で注記すること)。 */
export async function readHostFs(path = "/"): Promise<HostFsInfo> {
  const fs = await statfs(path);
  const totalBytes = fs.blocks * fs.bsize;
  const freeBytes = fs.bavail * fs.bsize;
  return { totalBytes, freeBytes, usedBytes: totalBytes - freeBytes };
}

async function readDiskImage(
  role: DiskImageInfo["role"],
  path: string,
  mountPointInVm: string,
): Promise<DiskImageInfo | null> {
  try {
    const s = await stat(path);
    return {
      role,
      path,
      apparentBytes: s.size,
      // st_blocks は常に 512 バイト単位 (POSIX)。ファイルシステムのブロックサイズとは無関係。
      allocatedBytes: s.blocks * 512,
      mountPointInVm,
    };
  } catch {
    // VM が一度も作られていない場合など。存在しないこと自体は異常ではない。
    return null;
  }
}

/** datadisk (コンテナデータ用) と root disk (OS 用) の実体。
 * どちらか片方が無くても (未作成の VM など) 配列から単に抜ける。 */
export async function readDiskImages(profile?: string): Promise<DiskImageInfo[]> {
  const [datadisk, root] = await Promise.all([
    readDiskImage("datadisk", datadiskImagePath(profile), "/mnt/lima-colima (→ /var/lib/docker)"),
    readDiskImage("root", rootDiskImagePath(profile), "/"),
  ]);
  return [datadisk, root].filter((x): x is DiskImageInfo => x !== null);
}

/** Docker Engine ソケットの存在確認。VM 停止中は存在しない ==「正常に停止中」の判定に使う。 */
export async function dockerSocketExists(profile?: string): Promise<{ path: string; exists: boolean }> {
  const path = dockerSocketPath(profile);
  try {
    await stat(path);
    return { path, exists: true };
  } catch {
    return { path, exists: false };
  }
}
