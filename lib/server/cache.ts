/**
 * サブプロセス起動レートを抑えるための3段構え:
 *   1. single-flight   — 同一キーの同時実行をひとつの Promise に畳む
 *   2. TTL キャッシュ   — クライアントのポーリング間隔と独立に結果を再利用する
 *   3. セマフォ         — SSH/ジョブ系クラスの同時実行数を上限で縛る
 *
 * Next dev の HMR はモジュールを再評価するため、モジュールレベルの Map は
 * リセット/二重化される。globalThis + Symbol.for で固定して回避する
 * (Prisma シングルトンと同じパターン)。
 */

const STORE_KEY = Symbol.for("colima-dashboard.cache");

type Entry = { value: unknown; expiresAt: number };

type Store = {
  ttl: Map<string, Entry>;
  inflight: Map<string, Promise<unknown>>;
  semaphores: Map<string, Semaphore>;
};

function store(): Store {
  const g = globalThis as unknown as Record<symbol, Store | undefined>;
  if (!g[STORE_KEY]) {
    g[STORE_KEY] = { ttl: new Map(), inflight: new Map(), semaphores: new Map() };
  }
  return g[STORE_KEY]!;
}

/** 同一キーで進行中の Promise があればそれに相乗りする。 */
export async function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const s = store();
  const existing = s.inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fn().finally(() => {
    s.inflight.delete(key);
  });
  s.inflight.set(key, promise);
  return promise;
}

export type TtlResult<T> = { value: T; cached: boolean };

/**
 * TTL キャッシュ + single-flight を合成したヘルパー。
 * `force` が true なら TTL を無視して再取得する (ただし single-flight は効く)。
 */
export async function withTtlCache<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
  force = false,
): Promise<TtlResult<T>> {
  const s = store();
  if (!force) {
    const entry = s.ttl.get(key);
    if (entry && entry.expiresAt > Date.now()) {
      return { value: entry.value as T, cached: true };
    }
  }
  const value = await singleFlight(key, fn);
  s.ttl.set(key, { value, expiresAt: Date.now() + ttlMs });
  return { value, cached: false };
}

class Semaphore {
  private queue: Array<() => void> = [];
  private active = 0;
  constructor(private readonly limit: number) {}

  async acquire(): Promise<() => void> {
    if (this.active < this.limit) {
      this.active++;
      return () => this.release();
    }
    return new Promise((resolve) => {
      this.queue.push(() => {
        this.active++;
        resolve(() => this.release());
      });
    });
  }

  private release() {
    this.active--;
    const next = this.queue.shift();
    if (next) next();
  }
}

/** 名前付きセマフォを取得(なければ作成)する。SSH クラスは concurrency=1、
 * ジョブも concurrency=1 で使う想定。 */
export function getSemaphore(key: string, limit: number): Semaphore {
  const s = store();
  let sem = s.semaphores.get(key);
  if (!sem) {
    sem = new Semaphore(limit);
    s.semaphores.set(key, sem);
  }
  return sem;
}

export async function withSemaphore<T>(key: string, limit: number, fn: () => Promise<T>): Promise<T> {
  const release = await getSemaphore(key, limit).acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}

/** update-config / debug 用: 現在の force 更新に最小間隔ガードをかける。
 * 直近 `minIntervalMs` 以内に force 済みならガードして false を返す。 */
export function allowForce(key: string, minIntervalMs: number): boolean {
  const s = store();
  const guardKey = `force-guard:${key}`;
  const entry = s.ttl.get(guardKey);
  const now = Date.now();
  if (entry && entry.expiresAt > now) return false;
  s.ttl.set(guardKey, { value: true, expiresAt: now + minIntervalMs });
  return true;
}
