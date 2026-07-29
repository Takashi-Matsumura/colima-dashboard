import { formatBytes, formatPercent } from "@/lib/format";
import type { Bottleneck, HeadroomAnalysis, Severity } from "@/lib/types";

const SEVERITY_TEXT: Record<Severity, string> = {
  ok: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
  critical: "text-red-600 dark:text-red-400",
};

const SEVERITY_BAR: Record<Severity, string> = {
  ok: "bg-emerald-500",
  warn: "bg-amber-500",
  critical: "bg-red-500",
};

const BOTTLENECK_LABEL: Record<Bottleneck, string> = {
  vm: "VM 内ディスク (/var/lib/docker)",
  host: "ホストディスク",
  none: "—",
};

/**
 * ヒーローカード: 「あと何 GB 書けるか」を1つの数字で。
 * これがユーザーの原体験 (ディスクが溢れる) に直接答える要素。
 */
export function HeadroomCard({ analysis }: { analysis: HeadroomAnalysis }) {
  if (analysis.headroomBytes === null) {
    return (
      <section className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950">
        <h2 className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">残り書き込み可能</h2>
        <p className="mt-2 text-sm text-neutral-400 dark:text-neutral-500">VM 起動中に判定できます。</p>
        {analysis.hostWillStarveFirst && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            ⚠️ ディスクイメージが上限まで育つと、ホスト側の空き容量が先に枯渇します。
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">残り書き込み可能</h2>
        <span className="text-xs text-neutral-400 dark:text-neutral-500">
          制約要因: {BOTTLENECK_LABEL[analysis.bottleneck]}
        </span>
      </div>
      <p className={`mt-1 text-4xl font-bold tabular-nums ${SEVERITY_TEXT[analysis.severity]}`}>
        {formatBytes(analysis.headroomBytes)}
      </p>

      {analysis.usedPercent !== null && (
        <div className="mt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-900">
            <div
              className={`h-full rounded-full ${SEVERITY_BAR[analysis.severity]}`}
              style={{ width: `${Math.min(100, analysis.usedPercent * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            VM 内 /var/lib/docker: {formatPercent(analysis.usedPercent)} 使用
          </p>
        </div>
      )}

      {analysis.hostWillStarveFirst && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          ⚠️ ディスクイメージが上限まで育つと、ホスト側の空き容量が先に枯渇します。
        </p>
      )}
      {analysis.sparseUnreturnedBytes > 5 * 1024 ** 3 && (
        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
          未返却 (sparse file): {formatBytes(analysis.sparseUnreturnedBytes)} — prune しても自動では縮みません。
        </p>
      )}
    </section>
  );
}
