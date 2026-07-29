/**
 * 履歴からの枯渇予測。最小二乗回帰による純関数 — サーバー(SSR)・
 * クライアントの両方から同じロジックで呼べる (lib/analysis.ts と同じ方針)。
 *
 * VM 内 /var/lib/docker とホスト / の両方を独立に予測し、
 * より早く枯渇する方を採用する。
 */
import type { ForecastConfidence, ForecastResult, HistorySample } from "./types";

const MIN_SAMPLES = 3;
const MIN_SPAN_HOURS = 2;
const REGRESSION_WINDOW_DAYS = 14;

type Point = { x: number; y: number };

function linearRegression(points: Point[]): { slope: number; r2: number } {
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (const p of points) {
    const predicted = slope * p.x + intercept;
    ssRes += (p.y - predicted) ** 2;
    ssTot += (p.y - meanY) ** 2;
  }
  const r2 = ssTot === 0 ? (ssRes === 0 ? 1 : 0) : 1 - ssRes / ssTot;

  return { slope, r2 };
}

function confidenceFromFit(sampleCount: number, spanHours: number, r2: number): ForecastConfidence {
  if (sampleCount < MIN_SAMPLES || spanHours < MIN_SPAN_HOURS) return "none";
  if (r2 >= 0.7 && spanHours >= 24) return "high";
  if (r2 >= 0.4 || spanHours >= 12) return "medium";
  return "low";
}

type TargetEval = {
  daysToFull: number | null;
  slopeBytesPerDay: number | null;
  confidence: ForecastConfidence;
  spanHours: number;
  sampleCount: number;
};

function evaluateTarget(points: Point[], freeAtLatestBytes: number): TargetEval {
  const sampleCount = points.length;
  if (sampleCount < MIN_SAMPLES) {
    return { daysToFull: null, slopeBytesPerDay: null, confidence: "none", spanHours: 0, sampleCount };
  }
  const spanHours = (points[sampleCount - 1].x - points[0].x) / 3_600_000;
  if (spanHours < MIN_SPAN_HOURS) {
    return { daysToFull: null, slopeBytesPerDay: null, confidence: "none", spanHours, sampleCount };
  }

  const { slope, r2 } = linearRegression(points);
  const slopeBytesPerDay = slope * 86_400_000;
  const confidence = confidenceFromFit(sampleCount, spanHours, r2);

  if (slopeBytesPerDay <= 0) {
    // 増加傾向にない (横ばい・減少) 場合は予測しない。
    return { daysToFull: null, slopeBytesPerDay, confidence: "none", spanHours, sampleCount };
  }

  return { daysToFull: freeAtLatestBytes / slopeBytesPerDay, slopeBytesPerDay, confidence, spanHours, sampleCount };
}

export function forecastExhaustion(samples: HistorySample[]): ForecastResult {
  const cutoffMs = Date.now() - REGRESSION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const recent = [...samples]
    .filter((s) => new Date(s.t).getTime() >= cutoffMs)
    .sort((a, b) => a.t.localeCompare(b.t));

  const vmSamples = recent.filter((s) => s.vmDockerUsedBytes !== null && s.vmDockerTotalBytes !== null);
  const vmPoints: Point[] = vmSamples.map((s) => ({ x: new Date(s.t).getTime(), y: s.vmDockerUsedBytes as number }));
  const vmLatest = vmSamples[vmSamples.length - 1];
  const vmFreeBytes = vmLatest ? (vmLatest.vmDockerTotalBytes as number) - (vmLatest.vmDockerUsedBytes as number) : 0;
  const vmEval = evaluateTarget(vmPoints, vmFreeBytes);

  // host は「空き」の系列しか無いため、符号反転して「使用相当量」として回帰する。
  const hostPoints: Point[] = recent.map((s) => ({ x: new Date(s.t).getTime(), y: -s.hostFreeBytes }));
  const hostLatest = recent[recent.length - 1];
  const hostFreeBytes = hostLatest ? hostLatest.hostFreeBytes : 0;
  const hostEval = evaluateTarget(hostPoints, hostFreeBytes);

  const candidates = (
    [
      { target: "vm" as const, ...vmEval },
      { target: "host" as const, ...hostEval },
    ] as const
  ).filter((c) => c.daysToFull !== null);

  if (candidates.length === 0) {
    const spanHours =
      recent.length > 1 ? (new Date(recent[recent.length - 1].t).getTime() - new Date(recent[0].t).getTime()) / 3_600_000 : 0;
    return {
      confidence: "none",
      daysToFull: null,
      slopeBytesPerDay: null,
      target: null,
      sampleCount: recent.length,
      spanHours,
    };
  }

  candidates.sort((a, b) => (a.daysToFull as number) - (b.daysToFull as number));
  const winner = candidates[0];
  return {
    confidence: winner.confidence,
    daysToFull: winner.daysToFull,
    slopeBytesPerDay: winner.slopeBytesPerDay,
    target: winner.target,
    sampleCount: winner.sampleCount,
    spanHours: winner.spanHours,
  };
}
