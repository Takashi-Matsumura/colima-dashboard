/**
 * 蓄積済みディスク使用量履歴の読み出し。枯渇予測は lib/forecast.ts (純関数) を
 * クライアント側で呼んで算出する — サーバー・クライアントで同じロジックを共有する。
 */
import type { NextRequest } from "next/server";
import { probeError, probeOk, type HistoryData } from "@/lib/types";
import { allowForce, withTtlCache } from "@/lib/server/cache";
import { readHistory } from "@/lib/server/history";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const wantsForce = request.nextUrl.searchParams.get("force") === "1";
  const force = wantsForce && allowForce("history", 2000);
  const start = Date.now();

  try {
    const { value: samples, cached } = await withTtlCache("history", 30_000, readHistory, force);
    const data: HistoryData = { samples };
    return Response.json(probeOk(data, Date.now() - start, cached));
  } catch (error) {
    return Response.json(probeError(error instanceof Error ? error.message : "unknown error"));
  }
}
