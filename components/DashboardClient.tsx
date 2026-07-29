"use client";

import { useCallback, useMemo } from "react";
import { usePolling } from "@/lib/client/usePolling";
import { analyzeHeadroom } from "@/lib/analysis";
import type { ConfigData, DockerDfData, DockerObjectsData, HistoryData, Probe, StatusData, VmDiskData } from "@/lib/types";
import { AllocationCard } from "./AllocationCard";
import { DiskStack } from "./DiskStack";
import { HeadroomCard } from "./HeadroomCard";
import { ProbeView } from "./Probe";
import { StatusBar } from "./StatusBar";
import { TopOffenders } from "./TopOffenders";
import { TrendCard } from "./TrendCard";
import { UsageBreakdown } from "./UsageBreakdown";
import { VmControls } from "./VmControls";

/** VM 停止中でポーリングを止めている間、無限スケルトンにしないために
 * 「正常に unavailable」なプレースホルダを合成する。 */
function stoppedFallback<T>(): Probe<T> {
  return { state: "unavailable", reason: "vm-stopped", generatedAt: new Date().toISOString() };
}

/**
 * 全ポーリングを所有する唯一の client 境界。
 * 下位コンポーネントは props を受け取るだけの純粋な表示部品にする —
 * これで「全体更新」ボタンの実装が自明になる。
 */
export function DashboardClient({
  initialStatus,
  initialConfig,
}: {
  initialStatus: Probe<StatusData>;
  initialConfig: Probe<ConfigData>;
}) {
  const status = usePolling<Probe<StatusData>>("/api/status", {
    intervalMs: 3_000,
    initialData: initialStatus,
  });
  const config = usePolling<Probe<ConfigData>>("/api/config", {
    intervalMs: null, // ほぼ変化しない構成情報。初回のみ + 手動更新。
    initialData: initialConfig,
  });

  const isRunning = status.data?.state === "ok" && status.data.data.profile?.status === "Running";

  // 遅い/中速の層は VM 起動中のみポーリングする。停止中は完全に止める。
  const dockerDf = usePolling<Probe<DockerDfData>>("/api/docker/df", { intervalMs: 20_000, enabled: isRunning });
  const vmDisk = usePolling<Probe<VmDiskData>>("/api/vm/disk", { intervalMs: 30_000, enabled: isRunning });
  const dockerObjects = usePolling<Probe<DockerObjectsData>>("/api/docker/objects", {
    intervalMs: 30_000,
    enabled: isRunning,
  });
  // 履歴は VM 停止中でも過去の記録を閲覧できるよう、常にポーリングする。
  const history = usePolling<Probe<HistoryData>>("/api/history", { intervalMs: 60_000 });

  const refreshAll = useCallback(() => {
    status.refresh();
    config.refresh();
    history.refresh();
    if (isRunning) {
      dockerDf.refresh();
      vmDisk.refresh();
      dockerObjects.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.refresh, config.refresh, history.refresh, dockerDf.refresh, vmDisk.refresh, dockerObjects.refresh, isRunning]);

  const analysis = useMemo(() => {
    if (status.data?.state !== "ok") return null;
    const vmData = vmDisk.data?.state === "ok" ? vmDisk.data.data : null;
    return analyzeHeadroom(status.data.data, vmData);
  }, [status.data, vmDisk.data]);

  const vmFilesystems = vmDisk.data?.state === "ok" ? vmDisk.data.data.filesystems : null;

  const dockerDfProbe = dockerDf.data ?? (!isRunning ? stoppedFallback<DockerDfData>() : null);
  const dockerObjectsProbe = dockerObjects.data ?? (!isRunning ? stoppedFallback<DockerObjectsData>() : null);
  const notInstalled = status.data?.state === "unavailable" && status.data.reason === "colima-not-installed";

  return (
    <div className="mx-auto max-w-4xl pb-16">
      <StatusBar statusProbe={status.data} onRefreshAll={refreshAll}>
        <VmControls disabled={notInstalled} onSettled={refreshAll} />
      </StatusBar>
      <main className="space-y-6 p-5">
        {analysis && <HeadroomCard analysis={analysis} />}
        <ProbeView
          probe={status.data}
          loading={status.loading}
          render={(data) => <DiskStack status={data} vmFilesystems={vmFilesystems} />}
        />
        <ProbeView
          probe={history.data}
          loading={history.loading}
          render={(data) => <TrendCard samples={data.samples} />}
        />
        <ProbeView probe={dockerDfProbe} loading={dockerDf.loading} render={(data) => <UsageBreakdown df={data} />} />
        <ProbeView
          probe={dockerObjectsProbe}
          loading={dockerObjects.loading}
          render={(data) => <TopOffenders objects={data} />}
        />
        <ProbeView probe={config.data} loading={config.loading} render={(data) => <AllocationCard config={data} />} />
      </main>
    </div>
  );
}
