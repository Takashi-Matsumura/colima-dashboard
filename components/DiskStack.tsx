"use client";

import { formatBytes } from "@/lib/format";
import type { StatusData, VmFilesystem } from "@/lib/types";
import { BarSegment, LayerBar, Legend } from "./LayerBar";

const COLOR = {
  other: "bg-neutral-300 dark:bg-neutral-700",
  colima: "bg-sky-500 dark:bg-sky-500",
  growth: "bg-sky-500/40 dark:bg-sky-400/30",
  free: "bg-neutral-100 dark:bg-neutral-900",
  allocated: "bg-sky-500 dark:bg-sky-500",
  unallocated: "bg-neutral-100 dark:bg-neutral-900",
  vmUsed: "bg-amber-500 dark:bg-amber-500",
  vmFree: "bg-neutral-100 dark:bg-neutral-900",
} as const;

/**
 * 3層のディスク可視化。層2(ディスクイメージ)と層3(VM内 /var/lib/docker)は
 * 同一デバイス(datadisk)の2つの見え方なので、同じ totalBytes スケールで描画する
 * — これにより「VM内で消してもホスト側は縮まない」sparse file の挙動が
 * 説明文なしに伝わる。
 */
export function DiskStack({
  status,
  vmFilesystems,
}: {
  status: StatusData;
  vmFilesystems?: VmFilesystem[] | null;
}) {
  const datadisk = status.diskImages.find((d) => d.role === "datadisk");
  const root = status.diskImages.find((d) => d.role === "root");
  const { host, commitment } = status;

  const potentialGrowth = Math.max(0, commitment.apparentTotalBytes - commitment.allocatedTotalBytes);
  const otherUsed = Math.max(0, host.usedBytes - commitment.allocatedTotalBytes);
  const hatchGrowth = Math.min(potentialGrowth, host.freeBytes);
  const plainFree = Math.max(0, host.freeBytes - hatchGrowth);

  const hostSegments: BarSegment[] = [
    { key: "他の用途", bytes: otherUsed, className: COLOR.other },
    { key: "Colima 実消費", bytes: commitment.allocatedTotalBytes, className: COLOR.colima },
    { key: "将来の成長余地", bytes: hatchGrowth, className: COLOR.growth, hatched: true },
    { key: "空き", bytes: plainFree, className: COLOR.free },
  ];

  const vmDocker = vmFilesystems?.find((f) => f.mountPoint === "/var/lib/docker");

  return (
    <section className="space-y-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
      <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">ディスクの3層構造</h2>

      {/* 層1: ホスト */}
      <div>
        <div className="mb-1 flex items-baseline justify-between text-xs text-neutral-500 dark:text-neutral-400">
          <span>ホスト /</span>
          <span>{formatBytes(host.totalBytes)}</span>
        </div>
        <LayerBar totalBytes={host.totalBytes} segments={hostSegments} />
        <Legend
          items={[
            { label: `他の用途 ${formatBytes(otherUsed)}`, className: COLOR.other },
            { label: `Colima 実消費 ${formatBytes(commitment.allocatedTotalBytes)}`, className: COLOR.colima },
            { label: `将来の成長余地 ${formatBytes(hatchGrowth)}`, className: COLOR.growth, hatched: true },
            { label: `空き ${formatBytes(host.freeBytes)}`, className: COLOR.free },
          ]}
        />
        {!commitment.hostCanAbsorbFullGrowth && (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            ⚠️ ディスクイメージが上限まで育つと、ホスト側の空き容量が先に枯渇します。
          </p>
        )}
      </div>

      {/* 層2: datadisk イメージ (ホストから見た姿) */}
      {datadisk && (
        <div>
          <div className="mb-1 flex items-baseline justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>datadisk イメージ（ホストから見た姿・sparse file）</span>
            <span>{formatBytes(datadisk.apparentBytes)}</span>
          </div>
          <LayerBar
            totalBytes={datadisk.apparentBytes}
            segments={[
              { key: "実消費", bytes: datadisk.allocatedBytes, className: COLOR.allocated },
              {
                key: "未割当",
                bytes: datadisk.apparentBytes - datadisk.allocatedBytes,
                className: COLOR.unallocated,
              },
            ]}
            ticks={[0.75, 0.9]}
          />
          <Legend
            items={[
              { label: `実消費 ${formatBytes(datadisk.allocatedBytes)}`, className: COLOR.allocated },
              {
                label: `未割当 ${formatBytes(datadisk.apparentBytes - datadisk.allocatedBytes)}`,
                className: COLOR.unallocated,
              },
            ]}
          />
        </div>
      )}

      {/* 層3: VM 内 /var/lib/docker (ゲストから見た姿) — 同じ datadisk 上のスケール */}
      {datadisk && (
        <div>
          <div className="mb-1 flex items-baseline justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>VM 内 /var/lib/docker（ゲストから見た姿）— 溢れるのはここ</span>
            <span>{formatBytes(datadisk.apparentBytes)}</span>
          </div>
          {vmDocker ? (
            <>
              <LayerBar
                totalBytes={datadisk.apparentBytes}
                segments={[
                  { key: "使用", bytes: vmDocker.usedBytes, className: COLOR.vmUsed },
                  { key: "空き", bytes: vmDocker.availBytes, className: COLOR.vmFree },
                ]}
                ticks={[0.75, 0.9]}
              />
              <Legend
                items={[
                  { label: `使用 ${formatBytes(vmDocker.usedBytes)} (${vmDocker.usedPercent}%)`, className: COLOR.vmUsed },
                  { label: `空き ${formatBytes(vmDocker.availBytes)}`, className: COLOR.vmFree },
                ]}
              />
              {datadisk.apparentBytes - datadisk.allocatedBytes - vmDocker.availBytes > 5 * 1024 ** 3 && (
                <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                  ↕ VM 内では空きがあるのに、ホスト側のファイルはまだ縮小されていません（sparse file は自動では縮まりません）。
                </p>
              )}
            </>
          ) : (
            <div className="flex h-6 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700 dark:text-neutral-500">
              VM 停止中 — 起動すると表示されます
            </div>
          )}
        </div>
      )}

      {/* 層2 (OS用 root disk): 折りたたみ */}
      {root && (
        <details className="text-xs text-neutral-500 dark:text-neutral-400">
          <summary className="cursor-pointer select-none">OS 用ディスク (root) の詳細</summary>
          <div className="mt-2">
            <div className="mb-1 flex items-baseline justify-between">
              <span>root disk イメージ</span>
              <span>{formatBytes(root.apparentBytes)}</span>
            </div>
            <LayerBar
              totalBytes={root.apparentBytes}
              heightClass="h-4"
              segments={[
                { key: "実消費", bytes: root.allocatedBytes, className: COLOR.allocated },
                { key: "未割当", bytes: root.apparentBytes - root.allocatedBytes, className: COLOR.unallocated },
              ]}
            />
          </div>
        </details>
      )}
    </section>
  );
}
