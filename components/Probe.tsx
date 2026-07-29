"use client";

import type { ReactNode } from "react";
import type { Probe, UnavailableReason } from "@/lib/types";

const REASON_LABEL: Record<UnavailableReason, string> = {
  "colima-not-installed": "Colima がインストールされていません",
  "vm-stopped": "VM は停止中です",
  "vm-transitioning": "VM は起動/停止処理中です",
  "docker-unreachable": "Docker デーモンに接続できません",
  timeout: "応答がタイムアウトしました",
};

/**
 * Probe<T> の state による共通描画。
 * unavailable は正常系 (グレー・エラー色を使わない)、error だけを赤banner扱いにする。
 */
export function ProbeView<T>({
  probe,
  loading,
  render,
}: {
  probe: Probe<T> | null;
  loading: boolean;
  render: (data: T) => ReactNode;
}) {
  if (!probe) {
    if (loading) {
      return <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />;
    }
    return null;
  }

  if (probe.state === "ok") {
    return <>{render(probe.data)}</>;
  }

  if (probe.state === "unavailable") {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 p-4 text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        <div className="font-medium">{REASON_LABEL[probe.reason]}</div>
        {probe.hint && <div className="mt-1 text-xs opacity-80">{probe.hint}</div>}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
      エラー: {probe.message}
    </div>
  );
}
