/**
 * Colima / Lima がホスト上に置くファイル・ソケットのパス導出。
 * 参照専用: このモジュールはファイルシステムに触れず、パス文字列を計算するだけ。
 */
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * 現時点でこのマシンには "default" プロファイルしか存在しない。
 * 複数プロファイルに対応する場合は、ここをハードコードせず
 * colima list --json が実際に返したプロファイル名の集合と照合すること
 * (形式チェックだけでは不十分 — plan.md 参照)。
 */
export const DEFAULT_PROFILE = "default";

/** Colima が Lima インスタンスに付ける名前。default プロファイルは "colima"、
 * それ以外は "colima-<profile>" になる (Colima の命名規約)。 */
export function limaInstanceName(profile: string): string {
  return profile === DEFAULT_PROFILE ? "colima" : `colima-${profile}`;
}

export function colimaHome(): string {
  return join(homedir(), ".colima");
}

/** limactl 系コマンドに渡す LIMA_HOME。Colima は独自の Lima ホームを使う。 */
export function limaHome(): string {
  return join(colimaHome(), "_lima");
}

export function profileDir(profile: string = DEFAULT_PROFILE): string {
  return join(colimaHome(), profile);
}

export function colimaYamlPath(profile: string = DEFAULT_PROFILE): string {
  return join(profileDir(profile), "colima.yaml");
}

/** VM 起動時にのみ存在する Docker Engine の Unix ソケット。
 * 存在しなければ「VM が停止している」ことの安価な判定に使える。 */
export function dockerSocketPath(profile: string = DEFAULT_PROFILE): string {
  return join(profileDir(profile), "docker.sock");
}

export function limaInstanceDir(profile: string = DEFAULT_PROFILE): string {
  return join(limaHome(), limaInstanceName(profile));
}

/** VM の root ディスクイメージ (OS 用、既定 20GiB)。 */
export function rootDiskImagePath(profile: string = DEFAULT_PROFILE): string {
  return join(limaInstanceDir(profile), "disk");
}

/** コンテナデータ用の追加ディスクイメージ (datadisk、既定 30GiB、sparse file)。 */
export function datadiskImagePath(profile: string = DEFAULT_PROFILE): string {
  return join(limaHome(), "_disks", limaInstanceName(profile), "datadisk");
}
