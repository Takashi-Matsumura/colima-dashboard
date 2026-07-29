/**
 * `/system/df` の正規化。docker system df -v 相当のデータを
 * DockerDfData (カテゴリ別サイズ・再利用可能量) に変換する。
 *
 * 再利用可能量 (reclaimable) は Docker CLI の内部アルゴリズムを完全再現しては
 * いない近似値: 「使用中でないオブジェクトのサイズ」を単純合算している。
 * イメージは SharedSize (他イメージと共有される層) を除いた分だけを
 * 再利用可能として計上する。
 */
import type { DockerDfCategory, DockerDfData, UnavailableReason } from "@/lib/types";
import { withTtlCache } from "./cache";
import {
  fetchSystemDf,
  type DockerBuildCacheRaw,
  type DockerContainerRaw,
  type DockerImageRaw,
  type DockerVolumeRaw,
} from "./dockerApi";
import { dockerPreflight } from "./preflight";
import { DEFAULT_PROFILE } from "./paths";

export type DockerDfOutcome =
  | { kind: "ok"; data: DockerDfData }
  | { kind: "unavailable"; reason: UnavailableReason; hint?: string }
  | { kind: "error"; message: string };

const SYSTEM_DF_CACHE_KEY = "docker.systemdf.raw";
const SYSTEM_DF_CACHE_TTL_MS = 8_000;

/** dockerDf.ts と dockerObjects.ts の両方が同じ生データを再利用するための
 * 共有キャッシュ。Engine API への同時多発リクエストを防ぐ。 */
export function getCachedSystemDf(socketPath: string, force = false) {
  return withTtlCache(SYSTEM_DF_CACHE_KEY, SYSTEM_DF_CACHE_TTL_MS, () => fetchSystemDf(socketPath), force);
}

function summarizeImages(images: DockerImageRaw[]): DockerDfCategory {
  const activeCount = images.filter((i) => i.Containers > 0).length;
  const sizeBytes = images.reduce((s, i) => s + (i.Size ?? 0), 0);
  const reclaimableBytes = images.reduce(
    (s, i) => s + (i.Containers > 0 ? 0 : Math.max(0, (i.Size ?? 0) - (i.SharedSize ?? 0))),
    0,
  );
  return { kind: "images", count: images.length, activeCount, sizeBytes, reclaimableBytes };
}

function summarizeContainers(containers: DockerContainerRaw[]): DockerDfCategory {
  const activeCount = containers.filter((c) => c.State === "running").length;
  const sizeBytes = containers.reduce((s, c) => s + Math.max(0, c.SizeRw ?? 0), 0);
  const reclaimableBytes = containers.reduce(
    (s, c) => s + (c.State === "running" ? 0 : Math.max(0, c.SizeRw ?? 0)),
    0,
  );
  return { kind: "containers", count: containers.length, activeCount, sizeBytes, reclaimableBytes };
}

function summarizeVolumes(volumes: DockerVolumeRaw[]): DockerDfCategory {
  const activeCount = volumes.filter((v) => (v.UsageData?.RefCount ?? 0) > 0).length;
  const sizeBytes = volumes.reduce((s, v) => s + Math.max(0, v.UsageData?.Size ?? 0), 0);
  const reclaimableBytes = volumes.reduce(
    (s, v) => s + ((v.UsageData?.RefCount ?? 0) > 0 ? 0 : Math.max(0, v.UsageData?.Size ?? 0)),
    0,
  );
  return { kind: "volumes", count: volumes.length, activeCount, sizeBytes, reclaimableBytes };
}

function summarizeBuildCache(entries: DockerBuildCacheRaw[]): DockerDfCategory {
  const activeCount = entries.filter((e) => e.InUse).length;
  const sizeBytes = entries.reduce((s, e) => s + Math.max(0, e.Size ?? 0), 0);
  const reclaimableBytes = entries.reduce((s, e) => s + (e.InUse ? 0 : Math.max(0, e.Size ?? 0)), 0);
  return { kind: "buildCache", count: entries.length, activeCount, sizeBytes, reclaimableBytes };
}

export async function buildDockerDf(profile: string = DEFAULT_PROFILE, force = false): Promise<DockerDfOutcome> {
  const pre = await dockerPreflight(profile);
  if (!pre.ok) return { kind: "unavailable", reason: pre.reason, hint: pre.hint };

  const { value: raw } = await getCachedSystemDf(pre.socketPath!, force);
  if (!raw.ok) {
    if (raw.reason === "timeout") return { kind: "unavailable", reason: "timeout" };
    return { kind: "unavailable", reason: "docker-unreachable", hint: raw.message };
  }

  const categories = [
    summarizeImages(raw.data.Images ?? []),
    summarizeContainers(raw.data.Containers ?? []),
    summarizeVolumes(raw.data.Volumes ?? []),
    summarizeBuildCache(raw.data.BuildCache ?? []),
  ];

  const data: DockerDfData = {
    categories,
    totalSizeBytes: categories.reduce((s, c) => s + c.sizeBytes, 0),
    totalReclaimableBytes: categories.reduce((s, c) => s + c.reclaimableBytes, 0),
  };

  return { kind: "ok", data };
}
