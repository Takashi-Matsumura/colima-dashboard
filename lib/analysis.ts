/**
 * ダッシュボードの価値の中核ロジック。
 * headroom(あと何GB書けるか) / bottleneck(制約はホストかVMか) / severity /
 * sparse file 未返却量 を、3本のレスポンス (StatusData + VmDiskData) から
 * 導出する純関数。どのエンドポイントにも埋め込まない
 * (複数エンドポイントに跨る導出値をどれか1本に住まわせると依存が歪むため)。
 */
import type { Bottleneck, HeadroomAnalysis, Severity, StatusData, VmDiskData } from "./types";

const WARN_THRESHOLD = 0.75;
const CRITICAL_THRESHOLD = 0.9;

export function analyzeHeadroom(status: StatusData, vmDisk: VmDiskData | null): HeadroomAnalysis {
  const sparseUnreturnedBytes = status.diskImages.reduce(
    (sum, d) => sum + Math.max(0, d.apparentBytes - d.allocatedBytes),
    0,
  );
  const hostWillStarveFirst = !status.commitment.hostCanAbsorbFullGrowth;

  const vmDockerFs = vmDisk?.filesystems.find((f) => f.mountPoint === "/var/lib/docker") ?? null;

  if (!vmDockerFs) {
    // VM 停止中は VM 側の空きが分からないため、ホスト側の情報だけで判断する。
    return {
      headroomBytes: null,
      bottleneck: "none",
      severity: "ok",
      usedPercent: null,
      hostWillStarveFirst,
      sparseUnreturnedBytes,
    };
  }

  const hostFree = status.host.freeBytes;
  const vmFree = vmDockerFs.availBytes;
  const headroomBytes = Math.min(hostFree, vmFree);
  const bottleneck: Bottleneck = vmFree <= hostFree ? "vm" : "host";
  const usedPercent = vmDockerFs.usedPercent / 100;

  let severity: Severity = "ok";
  if (usedPercent >= CRITICAL_THRESHOLD) severity = "critical";
  else if (usedPercent >= WARN_THRESHOLD) severity = "warn";

  return { headroomBytes, bottleneck, severity, usedPercent, hostWillStarveFirst, sparseUnreturnedBytes };
}
