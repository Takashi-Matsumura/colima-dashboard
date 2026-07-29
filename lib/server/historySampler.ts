/**
 * /api/vm/disk が成功した際に呼ばれ、現在の状態を1サンプルとして記録する。
 * history.ts 側で5分スロットルされるため、ポーリングのたびに呼んでよい。
 */
import type { HistorySample, VmDiskData } from "@/lib/types";
import { buildDockerDf } from "./dockerDf";
import { recordSample } from "./history";
import { buildStatus } from "./statusService";

export async function maybeRecordSample(vmDisk: VmDiskData): Promise<void> {
  const vmDockerFs = vmDisk.filesystems.find((f) => f.mountPoint === "/var/lib/docker") ?? null;

  const [statusOutcome, dfOutcome] = await Promise.all([buildStatus(), buildDockerDf()]);
  if (statusOutcome.kind !== "ok") return;

  const sample: HistorySample = {
    t: new Date().toISOString(),
    vmDockerUsedBytes: vmDockerFs?.usedBytes ?? null,
    vmDockerTotalBytes: vmDockerFs?.totalBytes ?? null,
    hostFreeBytes: statusOutcome.data.host.freeBytes,
    dsAllocatedBytes: statusOutcome.data.commitment.allocatedTotalBytes,
    dockerTotalBytes: dfOutcome.kind === "ok" ? dfOutcome.data.totalSizeBytes : null,
    dockerReclaimableBytes: dfOutcome.kind === "ok" ? dfOutcome.data.totalReclaimableBytes : null,
  };

  await recordSample(sample);
}
