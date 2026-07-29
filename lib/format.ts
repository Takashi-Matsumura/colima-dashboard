/**
 * バイト数・パーセント・相対時刻のフォーマッタ。
 * サーバー(SSR)・クライアントの両方から呼ばれる純関数。
 */

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

/** 1024 base (GiB 相当だが表示は慣用的に "GB" と書く)。 */
export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes)) return "—";
  const sign = bytes < 0 ? "-" : "";
  let value = Math.abs(bytes);
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < UNITS.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const formatted = unitIndex === 0 ? String(value) : value.toFixed(digits);
  return `${sign}${formatted} ${UNITS[unitIndex]}`;
}

export function formatPercent(ratio: number, digits = 0): string {
  if (!Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "—";
  const diffMs = now - then;
  const diffSec = Math.round(diffMs / 1000);
  if (diffSec < 2) return "たった今";
  if (diffSec < 60) return `${diffSec}秒前`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分前`;
  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) return `${diffHour}時間前`;
  const diffDay = Math.round(diffHour / 24);
  return `${diffDay}日前`;
}

export function clampRatio(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, used / total));
}
