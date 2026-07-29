/**
 * 割当・構成情報。ほとんど変化しないので TTL 60s。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk, probeUnavailable } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { buildLimaConfig } from "@/lib/server/limaConfig";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("config", 2000);
  const start = Date.now();

  try {
    const { value: outcome, cached } = await withTtlCache("config", 60_000, () => buildLimaConfig(), force);

    if (outcome.kind === "ok") {
      return Response.json(probeOk(outcome.data, Date.now() - start, cached));
    }
    if (outcome.kind === "not-installed") {
      return Response.json(probeUnavailable("colima-not-installed", "limactl コマンドが見つかりません。"));
    }
    if (outcome.kind === "no-instance") {
      return Response.json(
        probeUnavailable("vm-stopped", "Colima インスタンスがまだ作成されていません。`colima start` で作成されます。"),
      );
    }
    return Response.json(probeError(outcome.message));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
