"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type PollingState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

export type PollingOptions<T> = {
  /** null なら初回のみ取得し、以降は refresh() が呼ばれるまで再取得しない。 */
  intervalMs: number | null;
  enabled?: boolean;
  /** SSR で取得済みの初期値。渡すとマウント時のフェッチ待ちなしで即座に描画できる
   * (page.tsx が lib/server/* を直接呼んで得た値を渡す想定)。 */
  initialData?: T | null;
};

/**
 * 依存ゼロの自前ポーリングフック。
 * SWR を入れない理由: 重複排除の本質はサーバー側の single-flight
 * (子プロセス起動の抑制) であって HTTP リクエストの重複ではないため。
 *
 * - document.hidden の間はポーリングを止める
 * - タブが再び見える/フォーカスされた瞬間に即時1回取得する
 * - エラー時は指数バックオフ (最大 32倍)
 */
export function usePolling<T>(url: string, opts: PollingOptions<T>): PollingState<T> {
  const { intervalMs, enabled = true, initialData = null } = opts;
  const [data, setData] = useState<T | null>(initialData);
  const [loading, setLoading] = useState(initialData === null && enabled);
  const [error, setError] = useState<string | null>(null);

  const backoffRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const hasDataRef = useRef(initialData !== null);

  const fetchOnce = useCallback(
    async (force = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const target = force ? `${url}${url.includes("?") ? "&" : "?"}force=1` : url;
      try {
        const res = await fetch(target, { signal: controller.signal });
        const json = (await res.json()) as T;
        setData(json);
        hasDataRef.current = true;
        setError(null);
        backoffRef.current = 0;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "unknown error");
        backoffRef.current = Math.min(backoffRef.current + 1, 5);
      } finally {
        setLoading(false);
        inFlightRef.current = false;
      }
    },
    [url],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    if (!hasDataRef.current) setLoading(true);

    const scheduleNext = () => {
      if (cancelled || intervalMs === null) return;
      const delay = intervalMs * 2 ** backoffRef.current;
      timerRef.current = setTimeout(tick, delay);
    };

    async function tick() {
      if (cancelled) return;
      if (!document.hidden) {
        await fetchOnce();
      }
      scheduleNext();
    }

    tick();

    const onVisible = () => {
      if (!document.hidden) fetchOnce();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      abortRef.current?.abort();
    };
  }, [enabled, intervalMs, fetchOnce]);

  const refresh = useCallback(() => {
    fetchOnce(true);
  }, [fetchOnce]);

  // enabled=false の間は、effect 内で setState する代わりに描画時に導出する
  // (React 推奨: 他の state から計算できる値は effect で同期しない)。
  return { data, loading: enabled ? loading : false, error, refresh };
}
