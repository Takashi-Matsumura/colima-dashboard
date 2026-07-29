"use client";

import { useMemo } from "react";
import { forecastExhaustion } from "@/lib/forecast";
import type { ForecastConfidence, HistorySample } from "@/lib/types";

function Sparkline({ points, width = 320, height = 44 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) {
    return (
      <div className="flex h-11 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700 dark:text-neutral-500">
        サンプル不足（ダッシュボードを開いている間に少しずつ蓄積されます）
      </div>
    );
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = width / (points.length - 1);
  const coords = points
    .map((p, i) => `${(i * stepX).toFixed(1)},${(height - ((p - min) / range) * height).toFixed(1)}`)
    .join(" ");

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="text-sky-500">
      <polyline points={coords} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
}

const CONFIDENCE_LABEL: Record<ForecastConfidence, string> = { none: "—", low: "低", medium: "中", high: "高" };
const TARGET_LABEL = { vm: "VM 内ディスク (/var/lib/docker)", host: "ホストディスク" } as const;

export function TrendCard({ samples }: { samples: HistorySample[] }) {
  const forecast = useMemo(() => forecastExhaustion(samples), [samples]);

  const vmSeries = samples.filter((s) => s.vmDockerUsedBytes !== null).map((s) => s.vmDockerUsedBytes as number);

  const first = samples[0]?.t;
  const last = samples[samples.length - 1]?.t;
  const spanText =
    first && last
      ? `${new Date(first).toLocaleString("ja-JP")} 〜 ${new Date(last).toLocaleString("ja-JP")}`
      : "まだ記録がありません";

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">使用量の推移と枯渇予測</h2>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">{samples.length} サンプル</span>
      </div>

      <Sparkline points={vmSeries} />

      <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">観測期間: {spanText}</p>

      <div className="mt-3 rounded-md bg-neutral-50 px-3 py-2 text-sm dark:bg-neutral-900">
        {forecast.daysToFull === null ? (
          <p className="text-neutral-500 dark:text-neutral-400">
            予測なし（データがまだ十分でないか、使用量に増加傾向が見られません）。
          </p>
        ) : (
          <p className="text-neutral-800 dark:text-neutral-200">
            このペースだと <span className="font-semibold">{TARGET_LABEL[forecast.target ?? "vm"]}</span> があと約{" "}
            <span className="font-semibold tabular-nums">{Math.max(0, Math.round(forecast.daysToFull))}日</span>{" "}
            で枯渇する見込みです（信頼度: {CONFIDENCE_LABEL[forecast.confidence]}）。
          </p>
        )}
      </div>
    </section>
  );
}
