/**
 * ジョブの進捗ログを SSE でストリーミングする。
 * colima start は 30〜60秒かかる本物の長時間処理であり、ここで初めて
 * SSE が正当化される (読み取り系のポーリングには使わない方針)。
 *
 * ReadableStream を返す作法は Next.js 公式ドキュメント
 * (node_modules/next/dist/docs/01-app/02-guides/streaming.md) の通り。
 */
import type { NextRequest } from "next/server";
import { getJob, subscribeJob } from "@/lib/server/jobs";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = getJob(id);
  if (!existing) {
    return new Response("job not found", { status: 404 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // 既にクローズ済みなら無視
        }
      };

      // 再接続時に備え、既存ログを一括で送ってから購読を開始する。
      for (const chunk of existing.logs) send("log", chunk);
      send("status", { status: existing.summary.status });

      if (existing.summary.status !== "running") {
        close();
        return;
      }

      const unsubscribe = subscribeJob(id, (event) => {
        if (event.type === "log") {
          send("log", event.chunk);
        } else {
          send("status", { status: event.status });
          close();
        }
      });

      request.signal.addEventListener("abort", () => {
        unsubscribe?.();
        close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
