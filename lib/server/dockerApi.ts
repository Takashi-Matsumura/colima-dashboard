/**
 * Docker Engine API を Unix ソケット直叩きするクライアント。
 *
 * docker CLI を使わない理由:
 *   - このマシンの docker context は `desktop-linux` (未起動) がアクティブで、
 *     CLI 経由だと context / DOCKER_HOST の混乱を常に抱える。ソケット直指定なら
 *     この問題が構造的に消える。
 *   - `/system/df` が正確な整数バイトを返す (CLI の --format json は
 *     "1.2GB" のような人間可読文字列でパーサが要る)。
 *   - 外部コマンド実行を増やさずに済む (攻撃面が増えない)。
 *
 * `fetch` は Unix ソケットに対応しないため node:http の socketPath を使う。
 * バージョン無指定パス (`/system/df`) を使う — daemon が既定バージョンで
 * 応答するので将来の docker バージョンでも壊れない。
 */
import http from "node:http";

type RawResponse = { status: number; body: string };

type RawResult =
  | { ok: true; response: RawResponse }
  | { ok: false; reason: "unreachable" | "timeout" };

function rawRequest(socketPath: string, path: string, timeoutMs: number): Promise<RawResult> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result: RawResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = http.request(
      { socketPath, path, method: "GET", timeout: timeoutMs, headers: { Host: "localhost" } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          done({ ok: true, response: { status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf-8") } });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      done({ ok: false, reason: "timeout" });
    });
    req.on("error", () => {
      done({ ok: false, reason: "unreachable" });
    });
    req.end();
  });
}

export type DockerRequestResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "unreachable" | "timeout" | "http-error"; status?: number; message?: string };

/** JSON を返すエンドポイント用 (/system/df 等)。 */
async function requestJson<T>(socketPath: string, path: string, timeoutMs: number): Promise<DockerRequestResult<T>> {
  const raw = await rawRequest(socketPath, path, timeoutMs);
  if (!raw.ok) return raw;

  const { status, body } = raw.response;
  if (status < 200 || status >= 300) {
    return { ok: false, reason: "http-error", status, message: body.slice(0, 500) };
  }
  try {
    return { ok: true, data: JSON.parse(body) as T };
  } catch {
    return { ok: false, reason: "http-error", status, message: "invalid JSON from Engine API" };
  }
}

/**
 * 生存確認。socket は存在するが daemon が死んでいるケースをここで検出する。
 * `/_ping` はプレーンテキスト "OK" を返す (JSON ではない) ため、
 * requestJson を使わず HTTP ステータスのみで判定する。
 */
export async function pingDocker(socketPath: string, timeoutMs = 800): Promise<boolean> {
  const raw = await rawRequest(socketPath, "/_ping", timeoutMs);
  return raw.ok && raw.response.status >= 200 && raw.response.status < 300;
}

// ---- /system/df のレスポンス型 (Docker Engine API、docker system df -v 相当) ----

export type DockerImageRaw = {
  Id: string;
  RepoTags: string[] | null;
  Created: number;
  Size: number;
  SharedSize: number;
  Containers: number;
};

export type DockerContainerRaw = {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Status: string;
  SizeRw?: number;
  SizeRootFs?: number;
};

export type DockerVolumeUsageData = { Size: number; RefCount: number } | null;

export type DockerVolumeRaw = {
  Name: string;
  CreatedAt?: string;
  UsageData?: DockerVolumeUsageData;
};

export type DockerBuildCacheRaw = {
  ID: string;
  Size: number;
  Shared: boolean;
  InUse: boolean;
};

export type DockerSystemDfRaw = {
  LayersSize?: number;
  Images: DockerImageRaw[] | null;
  Containers: DockerContainerRaw[] | null;
  Volumes: DockerVolumeRaw[] | null;
  BuildCache: DockerBuildCacheRaw[] | null;
};

export function fetchSystemDf(socketPath: string, timeoutMs = 8_000) {
  return requestJson<DockerSystemDfRaw>(socketPath, "/system/df", timeoutMs);
}
