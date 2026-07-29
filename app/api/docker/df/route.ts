/**
 * 中速層: Docker Engine API /system/df。socket 不在 (VM 停止) は正常系として返す。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk, probeUnavailable } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { buildDockerDf } from "@/lib/server/dockerDf";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("docker.df", 2000);
  const start = Date.now();

  try {
    const { value: outcome, cached } = await withTtlCache("docker.df", 10_000, () => buildDockerDf(undefined, force), force);

    if (outcome.kind === "ok") return Response.json(probeOk(outcome.data, Date.now() - start, cached));
    if (outcome.kind === "unavailable") return Response.json(probeUnavailable(outcome.reason, outcome.hint));
    return Response.json(probeError(outcome.message));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
