"use client";

import { useEffect, useState } from "react";
import { formatRelativeTime } from "@/lib/format";
import type { Probe, StatusData } from "@/lib/types";

const STATUS_BADGE: Record<string, string> = {
  Running: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  Stopped: "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
};

function badgeClass(status: string | undefined): string {
  if (!status) return "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400";
  return STATUS_BADGE[status] ?? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300";
}

export function StatusBar({
  statusProbe,
  onRefreshAll,
  children,
}: {
  statusProbe: Probe<StatusData> | null;
  onRefreshAll: () => void;
  children?: React.ReactNode;
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5_000);
    return () => clearInterval(id);
  }, []);

  const profile = statusProbe?.state === "ok" ? statusProbe.data.profile : null;
  const generatedAt = statusProbe?.generatedAt;

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-neutral-200 bg-white/90 px-5 py-3 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
      <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        Colima: {profile?.name ?? "—"}
      </span>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass(profile?.status)}`}>
        {profile?.status ??
          (statusProbe?.state === "unavailable" && statusProbe.reason === "colima-not-installed"
            ? "未インストール"
            : "不明")}
      </span>
      {profile && <span className="text-xs text-neutral-500 dark:text-neutral-400">{profile.arch}</span>}

      <div className="ml-auto flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
        {children}
        {generatedAt && <span>最終更新: {formatRelativeTime(generatedAt)}</span>}
        <button
          type="button"
          onClick={onRefreshAll}
          className="rounded-md border border-neutral-300 px-3 py-1 font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
        >
          全体更新
        </button>
      </div>
    </div>
  );
}
