/**
 * 高速層: colima list --json + fs.stat/statfs のみで完結する (~30ms)。
 * サブプロセスは軽量な colima.list ひとつだけで、VM が停止中でも
 * HTTP 200 + state:'unavailable' ではなく、正常な StatusData を返す
 * (profile.status: 'Stopped' として表現する。停止中は異常ではない)。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { buildStatus } from "@/lib/server/statusService";

// Cache Components 無効 (next.config.ts) の下でも、このルートは常に最新の
// 状態を返す必要があるため明示しておく。
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("status", 2000);
  const start = Date.now();

  try {
    const { value, cached } = await withTtlCache("status", 1_000, buildStatus, force);
    if (value.kind === "not-installed") {
      return Response.json({
        state: "unavailable",
        reason: "colima-not-installed",
        hint: "colima コマンドが見つかりません。`brew install colima` でインストールしてください。",
        generatedAt: new Date().toISOString(),
      });
    }
    return Response.json(probeOk(value.data, Date.now() - start, cached));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
