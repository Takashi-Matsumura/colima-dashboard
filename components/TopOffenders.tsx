import { formatBytes } from "@/lib/format";
import type { DockerObjectsData } from "@/lib/types";

function Badge({ children, tone }: { children: React.ReactNode; tone: "warn" | "neutral" }) {
  const cls =
    tone === "warn"
      ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
      : "bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400";
  return <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${cls}`}>{children}</span>;
}

function EmptyRow() {
  return <p className="py-1 text-neutral-400 dark:text-neutral-600">対象なし</p>;
}

export function TopOffenders({ objects }: { objects: DockerObjectsData }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
      <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">大きいオブジェクト Top 10</h2>

      <div className="space-y-5 text-xs">
        <div>
          <h3 className="mb-1.5 font-medium text-neutral-600 dark:text-neutral-400">Images</h3>
          {objects.topImages.length === 0 ? (
            <EmptyRow />
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {objects.topImages.map((img) => (
                <li key={img.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="truncate font-mono text-neutral-700 dark:text-neutral-300">
                    {img.repoTags.length > 0 ? img.repoTags.join(", ") : `<none> (${img.id})`}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {img.dangling && <Badge tone="warn">dangling</Badge>}
                    <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                      {formatBytes(img.sizeBytes)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-1.5 font-medium text-neutral-600 dark:text-neutral-400">Volumes</h3>
          {objects.topVolumes.length === 0 ? (
            <EmptyRow />
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {objects.topVolumes.map((v) => (
                <li key={v.name} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="truncate font-mono text-neutral-700 dark:text-neutral-300">{v.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {v.refCount === 0 && <Badge tone="warn">未参照</Badge>}
                    <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                      {v.sizeBytes !== null ? formatBytes(v.sizeBytes) : "—"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-1.5 font-medium text-neutral-600 dark:text-neutral-400">Containers（書き込みレイヤ）</h3>
          {objects.topContainers.length === 0 ? (
            <EmptyRow />
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {objects.topContainers.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="truncate font-mono text-neutral-700 dark:text-neutral-300">{c.name || c.id}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge tone={c.state === "running" ? "neutral" : "warn"}>{c.state}</Badge>
                    <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                      {c.sizeRwBytes !== null ? formatBytes(c.sizeRwBytes) : "—"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
