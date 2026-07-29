/**
 * 実行可能コマンドの allowlist。
 *
 * 引数はすべて静的なリテラル配列 — ユーザー入力が argv に到達する経路はゼロ。
 * これが「任意コマンド実行の穴を作らない」という制約の実体。
 * 新しいコマンドを足すときも、ここに静的なエントリを追加する以外の
 * 経路を作らないこと (テンプレートリテラルでコマンド文字列を組み立てない)。
 */
import { limaInstanceName, DEFAULT_PROFILE } from "./paths";

export type CommandKey =
  | "colima.list"
  | "lima.list"
  | "vm.df"
  | "colima.start"
  | "colima.stop"
  | "colima.restart";

export type CommandSpec = {
  binName: "colima" | "limactl";
  args: readonly string[];
  timeoutMs: number;
  needsLimaHome: boolean;
  /** 指定するとそのキーのセマフォ(concurrency=1)で直列化される。 */
  concurrencyKey?: "ssh" | "job";
};

// 現状このマシンには "default" プロファイルしか存在しないため、
// Lima インスタンス名を静的に確定できる。複数プロファイル対応時は
// commands.ts を書き換えず、呼び出し側でプロファイルを検証してから
// 対応するテーブルを選択すること。
const INSTANCE_NAME = limaInstanceName(DEFAULT_PROFILE);

export const COMMANDS: Record<CommandKey, CommandSpec> = {
  "colima.list": {
    binName: "colima",
    args: ["list", "--json"],
    timeoutMs: 1_500,
    needsLimaHome: false,
  },
  "lima.list": {
    binName: "limactl",
    args: ["list", "--json"],
    timeoutMs: 2_000,
    needsLimaHome: true,
  },
  "vm.df": {
    binName: "limactl",
    args: [
      "shell",
      "--workdir",
      "/",
      INSTANCE_NAME,
      "--",
      "df",
      "-P",
      "-k",
      "-T",
      "/",
      "/mnt/lima-colima",
      "/var/lib/docker",
    ],
    timeoutMs: 6_000,
    needsLimaHome: true,
    concurrencyKey: "ssh",
  },
  "colima.start": {
    binName: "colima",
    args: ["start"],
    timeoutMs: 120_000,
    needsLimaHome: false,
    concurrencyKey: "job",
  },
  "colima.stop": {
    binName: "colima",
    args: ["stop"],
    timeoutMs: 60_000,
    needsLimaHome: false,
    concurrencyKey: "job",
  },
  "colima.restart": {
    binName: "colima",
    args: ["restart"],
    timeoutMs: 150_000,
    needsLimaHome: false,
    concurrencyKey: "job",
  },
};
