/**
 * execFile ラッパ層。セキュリティ要件がここに集中する:
 *   - execFile のみ。exec/shell:true は使わない。
 *   - バイナリは絶対パス解決済み (binaries.ts)、引数は静的 (commands.ts) —
 *     ユーザー入力が argv に到達する経路はない。
 *   - 環境変数はゼロから構築する (process.env をスプレッドしない)。
 *   - タイムアウト・maxBuffer を必ず設定する。
 *   - exit code != 0 でも stdout を捨てない
 *     (例: df は対象パスの一部が無いと exit 1 になるが、残りの行は正常に出る)。
 */
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { candidatePathEnv, resolveBinary } from "./binaries";
import { withSemaphore } from "./cache";
import { COMMANDS, type CommandKey } from "./commands";
import { limaHome } from "./paths";

export type ExecResult = {
  /** バイナリの起動自体に成功したか (exit code が非0でも true になりうる)。 */
  spawned: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  spawnErrorCode: string | null;
};

const DEFAULT_MAX_BUFFER = 8 * 1024 * 1024;

function buildEnv(needsLimaHome: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    // Next.js の型定義が NODE_ENV を必須にしているだけで、意図的に継承しているわけではない。
    NODE_ENV: process.env.NODE_ENV,
    PATH: candidatePathEnv(),
    HOME: homedir(),
  };
  if (needsLimaHome) {
    env.LIMA_HOME = limaHome();
  }
  return env;
}

function execFileCore(
  bin: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args as string[],
      {
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        maxBuffer: DEFAULT_MAX_BUFFER,
        env,
        signal,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            spawned: true,
            stdout: stdout.toString(),
            stderr: stderr.toString(),
            exitCode: 0,
            signal: null,
            timedOut: false,
            spawnErrorCode: null,
          });
          return;
        }

        const err = error as NodeJS.ErrnoException & { signal?: string; killed?: boolean };
        // spawn そのものの失敗 (バイナリが見つからない等) は err.code が文字列になる。
        // プロセスが起動して非0で終了した場合は err.code が数値になる。
        const isSpawnFailure = typeof err.code === "string";

        resolve({
          spawned: !isSpawnFailure,
          stdout: stdout?.toString() ?? "",
          stderr: stderr?.toString() ?? "",
          exitCode: typeof err.code === "number" ? err.code : null,
          signal: err.signal ?? null,
          timedOut: Boolean(err.killed && err.signal === "SIGKILL"),
          spawnErrorCode: isSpawnFailure ? (err.code as string) : null,
        });
      },
    );
  });
}

export type RunCommandOutcome =
  | { ok: true; result: ExecResult }
  | { ok: false; reason: "binary-not-found" };

/**
 * allowlist に登録されたコマンドを実行する。
 * concurrencyKey が設定されている場合は該当セマフォ(concurrency=1)で直列化する。
 */
export async function runCommand(key: CommandKey, signal?: AbortSignal): Promise<RunCommandOutcome> {
  const spec = COMMANDS[key];
  const bin = await resolveBinary(spec.binName);
  if (!bin) {
    return { ok: false, reason: "binary-not-found" };
  }

  const env = buildEnv(spec.needsLimaHome);
  const run = () => execFileCore(bin, spec.args, env, spec.timeoutMs, signal);

  const result = spec.concurrencyKey
    ? await withSemaphore(spec.concurrencyKey, 1, run)
    : await run();

  return { ok: true, result };
}

export type PreparedCommand = {
  bin: string;
  args: readonly string[];
  env: NodeJS.ProcessEnv;
  spec: (typeof COMMANDS)[CommandKey];
};

/**
 * バイナリ解決 + 環境変数構築だけを行う (実行しない)。
 * jobs.ts が長時間実行 + ストリーミングログのために node:child_process.spawn を
 * 直接使う際、binaries.ts/commands.ts と同じ解決ロジックを再利用するためのもの。
 */
export async function prepareCommand(key: CommandKey): Promise<PreparedCommand | null> {
  const spec = COMMANDS[key];
  const bin = await resolveBinary(spec.binName);
  if (!bin) return null;
  return { bin, args: spec.args, env: buildEnv(spec.needsLimaHome), spec };
}
