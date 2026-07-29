"use client";

import { useEffect, useRef, useState } from "react";
import type { ActionName, JobInfo, JobStatus } from "@/lib/types";

const ACTION_LABEL: Record<ActionName, string> = {
  start: "起動",
  stop: "停止",
  restart: "再起動",
};

const STATUS_LABEL: Record<JobStatus, string> = {
  running: "実行中…",
  succeeded: "完了",
  failed: "失敗",
  aborted: "中断",
};

type LogChunk = { stream: "stdout" | "stderr"; text: string; t: number };

/**
 * VM 操作ボタン。POST /api/actions でジョブを起票し、
 * SSE (/api/jobs/[id]/stream) で進捗ログを受け取る。
 * 完了時に onSettled を呼び、呼び出し元 (DashboardClient) が全体を再取得する。
 */
export function VmControls({
  disabled,
  onSettled,
}: {
  disabled?: boolean;
  onSettled: () => void;
}) {
  const [job, setJob] = useState<JobInfo | null>(null);
  const [logs, setLogs] = useState<LogChunk[]>([]);
  const esRef = useRef<EventSource | null>(null);
  const logBoxRef = useRef<HTMLPreElement | null>(null);

  const attachStream = (jobInfo: JobInfo) => {
    esRef.current?.close();
    setJob(jobInfo);
    setLogs([]);

    const es = new EventSource(`/api/jobs/${jobInfo.id}/stream`);
    esRef.current = es;

    es.addEventListener("log", (event) => {
      const chunk = JSON.parse((event as MessageEvent).data) as LogChunk;
      setLogs((prev) => [...prev.slice(-500), chunk]);
    });

    es.addEventListener("status", (event) => {
      const data = JSON.parse((event as MessageEvent).data) as { status: JobStatus };
      setJob((prev) => (prev ? { ...prev, status: data.status } : prev));
      if (data.status !== "running") {
        es.close();
        onSettled();
      }
    });

    es.onerror = () => {
      es.close();
    };
  };

  // マウント時、既に実行中のジョブがあれば再接続する (ページ再読み込み対策)。
  useEffect(() => {
    let cancelled = false;
    fetch("/api/actions")
      .then((res) => res.json())
      .then((data: { job: JobInfo | null }) => {
        if (!cancelled && data.job && data.job.status === "running") {
          attachStream(data.job);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      esRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    logBoxRef.current?.scrollTo({ top: logBoxRef.current.scrollHeight });
  }, [logs]);

  const running = job?.status === "running";

  const trigger = async (action: ActionName) => {
    const res = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok && data.job) {
      attachStream(data.job as JobInfo);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {(["start", "stop", "restart"] as const).map((action) => (
        <button
          key={action}
          type="button"
          disabled={disabled || running}
          onClick={() => trigger(action)}
          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
        >
          {ACTION_LABEL[action]}
        </button>
      ))}
      {job && (
        <details className="relative text-xs" open={running}>
          <summary className="cursor-pointer select-none text-neutral-500 dark:text-neutral-400">
            {ACTION_LABEL[job.action]}: {STATUS_LABEL[job.status]}
          </summary>
          <pre
            ref={logBoxRef}
            className="absolute right-0 z-20 mt-1 max-h-48 w-96 overflow-auto whitespace-pre-wrap rounded-md border border-neutral-300 bg-neutral-950 p-2 font-mono text-[11px] text-neutral-100 shadow-lg dark:border-neutral-700"
          >
            {logs.map((c) => c.text).join("") || "…"}
          </pre>
        </details>
      )}
    </div>
  );
}
