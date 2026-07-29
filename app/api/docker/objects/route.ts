/**
 * TopOffenders 用: 大きいイメージ/ボリューム/コンテナ Top10。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk, probeUnavailable } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { buildDockerObjects } from "@/lib/server/dockerObjects";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("docker.objects", 2000);
  const start = Date.now();

  try {
    const { value: outcome, cached } = await withTtlCache(
      "docker.objects",
      15_000,
      () => buildDockerObjects(undefined, force),
      force,
    );

    if (outcome.kind === "ok") return Response.json(probeOk(outcome.data, Date.now() - start, cached));
    if (outcome.kind === "unavailable") return Response.json(probeUnavailable(outcome.reason, outcome.hint));
    return Response.json(probeError(outcome.message));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
