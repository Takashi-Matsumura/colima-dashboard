/**
 * ディスク可視化の共通プリミティブ: セグメント積み上げバー + 閾値ティック。
 * DiskStack が「同一ピクセルスケール」を実現するための基礎部品。
 */
export type BarSegment = {
  key: string;
  bytes: number;
  className: string;
  hatched?: boolean;
};

const HATCH_STYLE = "repeating-linear-gradient(45deg, rgba(0,0,0,0.18) 0 4px, transparent 4px 8px)";

export function LayerBar({
  totalBytes,
  segments,
  ticks = [],
  heightClass = "h-6",
}: {
  totalBytes: number;
  segments: BarSegment[];
  ticks?: number[];
  heightClass?: string;
}) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-700 ${heightClass}`}
    >
      <div className="flex h-full w-full">
        {segments.map((seg) => {
          const pct = totalBytes > 0 ? (seg.bytes / totalBytes) * 100 : 0;
          if (pct <= 0) return null;
          return (
            <div
              key={seg.key}
              className={seg.className}
              style={{
                width: `${pct}%`,
                backgroundImage: seg.hatched ? HATCH_STYLE : undefined,
              }}
              title={seg.key}
            />
          );
        })}
      </div>
      {ticks.map((ratio) => (
        <div
          key={ratio}
          className="pointer-events-none absolute top-0 h-full w-px bg-neutral-500/70 dark:bg-neutral-300/70"
          style={{ left: `${ratio * 100}%` }}
        />
      ))}
    </div>
  );
}

export function Legend({
  items,
}: {
  items: Array<{ label: string; className: string; hatched?: boolean }>;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-sm ${item.className}`}
            style={{ backgroundImage: item.hatched ? HATCH_STYLE : undefined }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}
