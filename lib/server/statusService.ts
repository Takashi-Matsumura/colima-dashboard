/**
 * 高速層のデータ組み立て。app/api/status/route.ts と app/page.tsx (SSR) の
 * 両方から呼ばれる共有ロジック — page.tsx が「自己 fetch せず lib/server/* を
 * 直接呼ぶ」ための実体。
 */
import type { StatusData } from "@/lib/types";
import { listColimaProfiles } from "./colima";
import { readDiskImages, readHostFs, dockerSocketExists } from "./hostDisk";
import { DEFAULT_PROFILE } from "./paths";

export type StatusOutcome = { kind: "ok"; data: StatusData } | { kind: "not-installed" };

export async function buildStatus(): Promise<StatusOutcome> {
  const [host, diskImages, dockerSocket, profilesOutcome] = await Promise.all([
    readHostFs("/"),
    readDiskImages(),
    dockerSocketExists(),
    listColimaProfiles(),
  ]);

  if (!profilesOutcome.ok) {
    if (profilesOutcome.reason === "colima-not-installed") {
      return { kind: "not-installed" };
    }
    throw new Error(profilesOutcome.message ?? "colima list failed");
  }

  const entry = profilesOutcome.profiles.find((p) => p.name === DEFAULT_PROFILE) ?? null;

  const apparentTotalBytes = diskImages.reduce((sum, d) => sum + d.apparentBytes, 0);
  const allocatedTotalBytes = diskImages.reduce((sum, d) => sum + d.allocatedBytes, 0);
  const potentialGrowthBytes = apparentTotalBytes - allocatedTotalBytes;

  const data: StatusData = {
    installed: true,
    profile: entry
      ? {
          name: entry.name,
          status: entry.status,
          arch: entry.arch,
          cpus: entry.cpus,
          memoryBytes: entry.memory,
          datadiskBytes: entry.disk,
        }
      : null,
    host: { path: "/", totalBytes: host.totalBytes, freeBytes: host.freeBytes, usedBytes: host.usedBytes },
    diskImages,
    dockerSocket,
    commitment: {
      apparentTotalBytes,
      allocatedTotalBytes,
      hostCanAbsorbFullGrowth: host.freeBytes >= potentialGrowthBytes,
    },
  };

  return { kind: "ok", data };
}
