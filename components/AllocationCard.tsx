import { formatBytes } from "@/lib/format";
import type { ConfigData } from "@/lib/types";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-neutral-100 py-1.5 last:border-0 dark:border-neutral-900">
      <span className="text-neutral-500 dark:text-neutral-400">{label}</span>
      <span className="font-medium text-neutral-900 dark:text-neutral-100">{value}</span>
    </div>
  );
}

export function AllocationCard({ config }: { config: ConfigData }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
      <h2 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">割当・構成</h2>
      <div className="text-sm">
        <Row label="CPU" value={`${config.cpus} vCPU`} />
        <Row label="メモリ" value={formatBytes(config.memoryBytes)} />
        <Row label="root ディスク (OS用)" value={formatBytes(config.diskBytes)} />
        <Row label="アーキテクチャ" value={config.arch} />
        <Row label="ランタイム" value={config.runtime} />
        <Row label="VM タイプ" value={config.vmType} />
        <Row label="マウント方式" value={config.mountType} />
        <Row label="Kubernetes" value={config.kubernetesEnabled ? "有効" : "無効"} />
        <Row label="ホスト名" value={config.hostname} />
      </div>
    </section>
  );
}
