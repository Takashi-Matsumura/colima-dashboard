import { DashboardClient } from "@/components/DashboardClient";
import { probeError, probeOk, type ConfigData, type Probe, type StatusData } from "@/lib/types";
import { buildLimaConfig } from "@/lib/server/limaConfig";
import { buildStatus } from "@/lib/server/statusService";

// Cache Components 無効 (next.config.ts) の下では、このページが毎回
// 最新の状態で SSR されることを明示しておく。
export const dynamic = "force-dynamic";

async function loadInitialStatus(): Promise<Probe<StatusData>> {
  const start = Date.now();
  try {
    const outcome = await buildStatus();
    if (outcome.kind === "not-installed") {
      return {
        state: "unavailable",
        reason: "colima-not-installed",
        hint: "colima コマンドが見つかりません。`brew install colima` でインストールしてください。",
        generatedAt: new Date().toISOString(),
      };
    }
    return probeOk(outcome.data, Date.now() - start, false);
  } catch (error) {
    return probeError(error instanceof Error ? error.message : "unknown error");
  }
}

async function loadInitialConfig(): Promise<Probe<ConfigData>> {
  const start = Date.now();
  try {
    const outcome = await buildLimaConfig();
    if (outcome.kind === "ok") return probeOk(outcome.data, Date.now() - start, false);
    if (outcome.kind === "not-installed") {
      return { state: "unavailable", reason: "colima-not-installed", generatedAt: new Date().toISOString() };
    }
    if (outcome.kind === "no-instance") {
      return {
        state: "unavailable",
        reason: "vm-stopped",
        hint: "Colima インスタンスがまだ作成されていません。`colima start` で作成されます。",
        generatedAt: new Date().toISOString(),
      };
    }
    return probeError(outcome.message);
  } catch (error) {
    return probeError(error instanceof Error ? error.message : "unknown error");
  }
}

export default async function Page() {
  // page.tsx は自己 fetch せず、lib/server/* を直接呼んで初期値を得る
  // (自己 fetch はアンチパターン、かつ dev では余計なラウンドトリップが遅い)。
  const [initialStatus, initialConfig] = await Promise.all([loadInitialStatus(), loadInitialConfig()]);

  return <DashboardClient initialStatus={initialStatus} initialConfig={initialConfig} />;
}
