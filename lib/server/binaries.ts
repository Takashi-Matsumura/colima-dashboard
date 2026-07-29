/**
 * colima / limactl バイナリの絶対パス解決。
 *
 * process.env.PATH を信用しない: PATH ハイジャックを避けるため、固定候補
 * ディレクトリのみを走査する。解決結果は globalThis に固定してキャッシュする
 * (Next dev の HMR でモジュールが再評価されても再走査しないため)。
 */
import { access, constants } from "node:fs/promises";
import { join } from "node:path";

const CANDIDATE_DIRS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"] as const;

type BinaryName = "colima" | "limactl";

const CACHE_KEY = Symbol.for("colima-dashboard.binaries");

type BinaryCache = {
  resolved: Map<BinaryName, string | null>;
  inflight: Map<BinaryName, Promise<string | null>>;
};

function store(): BinaryCache {
  const g = globalThis as unknown as Record<symbol, BinaryCache | undefined>;
  if (!g[CACHE_KEY]) {
    g[CACHE_KEY] = { resolved: new Map(), inflight: new Map() };
  }
  return g[CACHE_KEY]!;
}

async function probe(dir: string, name: BinaryName): Promise<string | null> {
  const candidate = join(dir, name);
  try {
    await access(candidate, constants.X_OK);
    return candidate;
  } catch {
    return null;
  }
}

/** 指定バイナリの絶対パスを解決する。見つからなければ null (Colima 未インストール扱い)。 */
export async function resolveBinary(name: BinaryName): Promise<string | null> {
  const s = store();
  if (s.resolved.has(name)) return s.resolved.get(name)!;

  const existingInflight = s.inflight.get(name);
  if (existingInflight) return existingInflight;

  const promise = (async () => {
    for (const dir of CANDIDATE_DIRS) {
      const found = await probe(dir, name);
      if (found) return found;
    }
    return null;
  })();

  s.inflight.set(name, promise);
  try {
    const result = await promise;
    s.resolved.set(name, result);
    return result;
  } finally {
    s.inflight.delete(name);
  }
}

/** colima は内部で limactl を呼ぶため、子プロセスの PATH には
 * 解決済みバイナリのディレクトリをすべて含める。 */
export function candidatePathEnv(): string {
  return CANDIDATE_DIRS.join(":");
}
