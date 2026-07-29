/**
 * ドメイン全体で共有する型定義。
 * サーバー(Route Handler)・クライアント(components)の両方から import する。
 */

// ---- 共通レスポンスエンベロープ ----------------------------------------

export type UnavailableReason =
  | "colima-not-installed"
  | "vm-stopped"
  | "vm-transitioning"
  | "docker-unreachable"
  | "timeout";

export type Probe<T> =
  | { state: "ok"; data: T; generatedAt: string; durationMs: number; cached: boolean }
  | { state: "unavailable"; reason: UnavailableReason; hint?: string; generatedAt: string }
  | { state: "error"; message: string; generatedAt: string };

export function probeOk<T>(data: T, durationMs: number, cached: boolean): Probe<T> {
  return { state: "ok", data, generatedAt: new Date().toISOString(), durationMs, cached };
}

export function probeUnavailable<T>(reason: UnavailableReason, hint?: string): Probe<T> {
  return { state: "unavailable", reason, hint, generatedAt: new Date().toISOString() };
}

export function probeError<T>(message: string): Probe<T> {
  return { state: "error", message, generatedAt: new Date().toISOString() };
}

// ---- /api/status --------------------------------------------------------

export type ColimaProfileStatus = "Running" | "Stopped" | "Broken" | string;

export type StatusData = {
  installed: true;
  profile: {
    name: string;
    status: ColimaProfileStatus;
    arch: string;
    cpus: number;
    memoryBytes: number;
    /** colima list --json の disk (datadisk のみ) */
    datadiskBytes: number;
  } | null;
  host: {
    path: "/";
    totalBytes: number;
    freeBytes: number;
    usedBytes: number;
  };
  diskImages: DiskImageInfo[];
  dockerSocket: {
    path: string;
    exists: boolean;
  };
  commitment: {
    apparentTotalBytes: number;
    allocatedTotalBytes: number;
    hostCanAbsorbFullGrowth: boolean;
  };
};

export type DiskImageInfo = {
  role: "datadisk" | "root";
  path: string;
  apparentBytes: number;
  allocatedBytes: number;
  mountPointInVm: string;
};

// ---- /api/config ---------------------------------------------------------

export type ConfigData = {
  profile: string;
  vmType: string;
  arch: string;
  cpus: number;
  memoryBytes: number;
  diskBytes: number; // root disk (VM 起動用)
  additionalDiskBytes: number | null; // datadisk
  runtime: string;
  mountType: string;
  kubernetesEnabled: boolean;
  hostname: string;
  dockerSocketPath: string;
};

// ---- /api/vm/disk ---------------------------------------------------------

export type VmFilesystem = {
  mountPoint: string;
  fsType: string;
  totalBytes: number;
  usedBytes: number;
  availBytes: number;
  usedPercent: number;
};

export type VmDiskData = {
  filesystems: VmFilesystem[];
};

// ---- /api/docker/df --------------------------------------------------------

export type DockerDfCategory = {
  kind: "images" | "containers" | "volumes" | "buildCache";
  count: number;
  activeCount: number;
  sizeBytes: number;
  reclaimableBytes: number;
};

export type DockerDfData = {
  categories: DockerDfCategory[];
  totalSizeBytes: number;
  totalReclaimableBytes: number;
};

// ---- /api/docker/objects ----------------------------------------------------

export type ImageInfo = {
  id: string;
  repoTags: string[];
  sizeBytes: number;
  sharedSizeBytes: number;
  containers: number;
  dangling: boolean;
  createdAt: string;
};

export type VolumeInfo = {
  name: string;
  sizeBytes: number | null;
  refCount: number;
  createdAt: string | null;
};

export type ContainerInfo = {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  sizeRwBytes: number | null;
};

export type DockerObjectsData = {
  topImages: ImageInfo[];
  topVolumes: VolumeInfo[];
  topContainers: ContainerInfo[];
};

// ---- /api/history -----------------------------------------------------------

export type HistorySample = {
  t: string; // ISO timestamp
  vmDockerUsedBytes: number | null;
  vmDockerTotalBytes: number | null;
  hostFreeBytes: number;
  dsAllocatedBytes: number;
  dockerTotalBytes: number | null;
  dockerReclaimableBytes: number | null;
};

export type HistoryData = {
  samples: HistorySample[];
};

// ---- /api/actions, jobs ------------------------------------------------------

export type ActionName = "start" | "stop" | "restart";

export type JobStatus = "running" | "succeeded" | "failed" | "aborted";

export type JobInfo = {
  id: string;
  action: ActionName;
  status: JobStatus;
  startedAt: string;
  finishedAt: string | null;
};

// ---- 分析結果（lib/analysis.ts, lib/forecast.ts の戻り値） --------------------

export type Bottleneck = "vm" | "host" | "none";
export type Severity = "ok" | "warn" | "critical";

export type HeadroomAnalysis = {
  headroomBytes: number | null;
  bottleneck: Bottleneck;
  severity: Severity;
  usedPercent: number | null;
  hostWillStarveFirst: boolean;
  sparseUnreturnedBytes: number; // apparent - allocated の合計（未返却分）
};

export type ForecastConfidence = "low" | "medium" | "high" | "none";

export type ForecastResult = {
  confidence: ForecastConfidence;
  daysToFull: number | null;
  slopeBytesPerDay: number | null;
  target: "vm" | "host" | null;
  sampleCount: number;
  spanHours: number;
};
