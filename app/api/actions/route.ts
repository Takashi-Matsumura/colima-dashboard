/**
 * VM 操作の起票。body は {action: 'start'|'stop'|'restart'} の allowlist のみ受け付ける。
 * ジョブは即座に ID を返し、実際の進捗は /api/jobs/[id]/stream の SSE で流す。
 */
import type { NextRequest } from "next/server";
import type { ActionName } from "@/lib/types";
import { getCurrentJob, startJob } from "@/lib/server/jobs";

export const dynamic = "force-dynamic";

const VALID_ACTIONS: readonly ActionName[] = ["start", "stop", "restart"];

function isActionName(value: unknown): value is ActionName {
  return typeof value === "string" && (VALID_ACTIONS as readonly string[]).includes(value);
}

/** 現在実行中のジョブを取得する (ページ再読み込み後の再接続用)。 */
export async function GET() {
  return Response.json({ job: getCurrentJob() });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const action = (body as { action?: unknown } | null)?.action;
  if (!isActionName(action)) {
    return Response.json({ error: "action must be one of: start, stop, restart" }, { status: 400 });
  }

  try {
    const outcome = await startJob(action);
    if (outcome.ok) {
      return Response.json({ job: outcome.job }, { status: 202 });
    }
    if (outcome.reason === "already-running") {
      return Response.json({ error: "already-running", job: outcome.job }, { status: 409 });
    }
    return Response.json({ error: "colima-not-installed" }, { status: 503 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "unknown error" }, { status: 500 });
  }
}
