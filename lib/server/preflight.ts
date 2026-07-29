/**
 * 「VM 停止中は正常」を安価に実現するプリフライトガード。
 * サブプロセス/HTTP 接続を試みる前に、まず軽いチェックで unavailable を返す。
 */
import type { UnavailableReason } from "@/lib/types";
import { pingDocker } from "./dockerApi";
import { listColimaProfiles } from "./colima";
import { dockerSocketExists } from "./hostDisk";
import { DEFAULT_PROFILE } from "./paths";

export type PreflightOutcome = { ok: true; socketPath?: string } | { ok: false; reason: UnavailableReason; hint?: string };

/** Docker Engine API を叩く前のガード。
 * socket が無ければ 'vm-stopped' (正常)。socket はあるが応答しなければ
 * 'docker-unreachable' (異常、daemon クラッシュ等) を返す。 */
export async function dockerPreflight(profile: string = DEFAULT_PROFILE): Promise<PreflightOutcome> {
  const { path, exists } = await dockerSocketExists(profile);
  if (!exists) {
    return { ok: false, reason: "vm-stopped" };
  }
  const reachable = await pingDocker(path, 800);
  if (!reachable) {
    return { ok: false, reason: "docker-unreachable", hint: "Docker デーモンが応答しません。VM の再起動が必要な場合があります。" };
  }
  return { ok: true, socketPath: path };
}

/** SSH (limactl shell) を叩く前のガード。colima list の結果 (安価) で判定する。 */
export async function vmPreflight(profile: string = DEFAULT_PROFILE): Promise<PreflightOutcome> {
  const outcome = await listColimaProfiles();
  if (!outcome.ok) {
    return { ok: false, reason: "colima-not-installed" };
  }
  const entry = outcome.profiles.find((p) => p.name === profile);
  if (!entry) {
    return { ok: false, reason: "vm-stopped", hint: "Colima インスタンスがまだ作成されていません。" };
  }
  if (entry.status !== "Running") {
    return { ok: false, reason: entry.status === "Stopped" ? "vm-stopped" : "vm-transitioning" };
  }
  return { ok: true };
}
