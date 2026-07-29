/**
 * 低速層: limactl shell 経由の VM 内 df (SSH、0.5〜2秒)。concurrency=1 で直列化。
 * 実際に新規取得できたとき (cached=false) にのみ、履歴サンプルを1件記録する
 * (history.ts 側でさらに5分スロットルされる)。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk, probeUnavailable } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { maybeRecordSample } from "@/lib/server/historySampler";
import { buildVmDisk } from "@/lib/server/vmDisk";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("vm.disk", 2000);
  const start = Date.now();

  try {
    const { value: outcome, cached } = await withTtlCache("vm.disk", 15_000, () => buildVmDisk(), force);

    if (outcome.kind === "ok") {
      if (!cached) {
        // 履歴記録の失敗でこのレスポンス自体を失敗させない。
        maybeRecordSample(outcome.data).catch(() => {});
      }
      return Response.json(probeOk(outcome.data, Date.now() - start, cached));
    }
    if (outcome.kind === "unavailable") return Response.json(probeUnavailable(outcome.reason, outcome.hint));
    return Response.json(probeError(outcome.message));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
