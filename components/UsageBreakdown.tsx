"use client";

import { useState } from "react";
import { formatBytes } from "@/lib/format";
import type { DockerDfCategory, DockerDfData } from "@/lib/types";

const CATEGORY_LABEL: Record<DockerDfCategory["kind"], string> = {
  images: "Images",
  buildCache: "Build Cache",
  volumes: "Local Volumes",
  containers: "Containers",
};

// 実行はしない。コピーして自分でターミナルに貼るワークフローに留める
// (削除は不可逆な操作であり、一手間が最後の防波堤になる)。
const CLEANUP_COMMANDS: Record<DockerDfCategory["kind"], string> = {
  images: "docker image prune -a",
  buildCache: "docker builder prune",
  volumes: "docker volume prune",
  containers: "docker container prune",
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="rounded border border-neutral-300 px-2 py-0.5 text-xs text-neutral-600 transition hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900"
    >
      {copied ? "コピーしました" : `コピー: ${text}`}
    </button>
  );
}

export function UsageBreakdown({ df }: { df: DockerDfData }) {
  const sorted = [...df.categories].sort((a, b) => b.sizeBytes - a.sizeBytes);
  const maxSize = Math.max(...sorted.map((c) => c.sizeBytes), 1);

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">何が容量を食っているか</h2>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          合計 {formatBytes(df.totalSizeBytes)} / 再利用可能 {formatBytes(df.totalReclaimableBytes)}
        </span>
      </div>
      <div className="space-y-3">
        {sorted.map((cat) => (
          <div key={cat.kind}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                {CATEGORY_LABEL[cat.kind]}（{cat.count}件, 使用中 {cat.activeCount}）
              </span>
              <span className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
                {formatBytes(cat.sizeBytes)}
                {cat.reclaimableBytes > 0 && (
                  <>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      再利用可 {formatBytes(cat.reclaimableBytes)}
                    </span>
                    <CopyButton text={CLEANUP_COMMANDS[cat.kind]} />
                  </>
                )}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-900">
              <div
                className="h-full rounded-full bg-sky-500"
                style={{ width: `${(cat.sizeBytes / maxSize) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
