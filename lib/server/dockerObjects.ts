/**
 * TopOffenders 用の詳細情報。dockerDf.ts と同じ `/system/df` の生データを
 * 再利用する (共有 TTL キャッシュ、Engine API への同時多発リクエストを防ぐ)。
 *
 * `/system/df` の Containers エントリは一覧用の要約であり、`Config.Env` 等の
 * 機密情報は元々含まれない (inspect 系エンドポイントを別途叩いていないため、
 * 「生データを返さない」というホワイトリスト射影の要件は自動的に満たされる)。
 * それでも明示的にフィールドを列挙してマッピングし、将来 Engine API の
 * レスポンスが拡張されても不要なフィールドが漏れ出さないようにする。
 */
import type { ContainerInfo, DockerObjectsData, ImageInfo, UnavailableReason, VolumeInfo } from "@/lib/types";
import { getCachedSystemDf } from "./dockerDf";
import { dockerPreflight } from "./preflight";
import { DEFAULT_PROFILE } from "./paths";

export type DockerObjectsOutcome =
  | { kind: "ok"; data: DockerObjectsData }
  | { kind: "unavailable"; reason: UnavailableReason; hint?: string }
  | { kind: "error"; message: string };

const TOP_N = 10;

function isDanglingImage(repoTags: string[] | null): boolean {
  if (!repoTags || repoTags.length === 0) return true;
  return repoTags.every((t) => t === "<none>:<none>");
}

export async function buildDockerObjects(profile: string = DEFAULT_PROFILE, force = false): Promise<DockerObjectsOutcome> {
  const pre = await dockerPreflight(profile);
  if (!pre.ok) return { kind: "unavailable", reason: pre.reason, hint: pre.hint };

  const { value: raw } = await getCachedSystemDf(pre.socketPath!, force);
  if (!raw.ok) {
    if (raw.reason === "timeout") return { kind: "unavailable", reason: "timeout" };
    return { kind: "unavailable", reason: "docker-unreachable", hint: raw.message };
  }

  const topImages: ImageInfo[] = [...(raw.data.Images ?? [])]
    .sort((a, b) => (b.Size ?? 0) - (a.Size ?? 0))
    .slice(0, TOP_N)
    .map((img) => ({
      id: img.Id.replace(/^sha256:/, "").slice(0, 12),
      repoTags: img.RepoTags ?? [],
      sizeBytes: img.Size ?? 0,
      sharedSizeBytes: img.SharedSize ?? 0,
      containers: img.Containers ?? 0,
      dangling: isDanglingImage(img.RepoTags),
      createdAt: new Date((img.Created ?? 0) * 1000).toISOString(),
    }));

  const topVolumes: VolumeInfo[] = [...(raw.data.Volumes ?? [])]
    .sort((a, b) => (b.UsageData?.Size ?? 0) - (a.UsageData?.Size ?? 0))
    .slice(0, TOP_N)
    .map((v) => ({
      name: v.Name,
      sizeBytes: v.UsageData?.Size ?? null,
      refCount: v.UsageData?.RefCount ?? 0,
      createdAt: v.CreatedAt ?? null,
    }));

  const topContainers: ContainerInfo[] = [...(raw.data.Containers ?? [])]
    .sort((a, b) => (b.SizeRw ?? 0) - (a.SizeRw ?? 0))
    .slice(0, TOP_N)
    .map((c) => ({
      id: c.Id.slice(0, 12),
      name: (c.Names?.[0] ?? "").replace(/^\//, ""),
      image: c.Image,
      state: c.State,
      status: c.Status,
      sizeRwBytes: c.SizeRw ?? null,
    }));

  return { kind: "ok", data: { topImages, topVolumes, topContainers } };
}
