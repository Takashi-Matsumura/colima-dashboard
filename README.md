# Colima Dashboard

[Colima](https://github.com/abiosoft/colima) の状態をローカルで可視化するダッシュボードです。Docker Desktop にあるような GUI が Colima には無く、ディスクが溢れても気づけないという課題を解決するために作られました。

## なぜ必要か

Colima のディスクは3層構造になっていて、層をまたぐと状態が見えなくなります。

| 層 | 実体 | 見える場所 |
|---|---|---|
| ホスト | `/` | `df` |
| ディスクイメージ (sparse file) | `~/.colima/_lima/_disks/<profile>/datadisk` | ホストの `stat` |
| VM 内 | `/var/lib/docker` | `colima ssh -- df` |

ホストの空き容量が潤沢でも、VM 内のディスク (既定 30GiB) を使い切れば Docker は動かなくなります。さらに sparse file は一度膨らむと `docker system prune` しても自動では縮まないため、「消したはずなのに減らない」という混乱が起きがちです。このダッシュボードは3層を同じスケールの積み上げバーで並べて表示し、この構造を一目で分かるようにします。

## 主な機能

- **残り書き込み可能**: あと何 GB 書けるか、ボトルネックがホストか VM かを表示
- **ディスクの3層可視化**: ホスト / ディスクイメージ / VM 内使用量を同一スケールで表示。sparse file の未返却分もハイライト
- **使用量の内訳**: Docker Engine API (`/system/df`) から Images / Containers / Volumes / Build Cache のサイズと再利用可能量を表示
- **大きいオブジェクト Top10**: dangling image・未参照 volume をフラグ付きで一覧表示
- **VM 操作**: start / stop / restart をダッシュボードから実行し、進捗ログをリアルタイム表示
- **使用量の推移と枯渇予測**: 履歴を蓄積し、このままのペースで何日後に枯渇するかを予測

VM が停止中でも、ホスト・ディスクイメージの情報とアラートは表示され続けます。

## セットアップ

```bash
npm install
npm run dev
```

[http://localhost:3000](http://localhost:3000) を開いてください。[Colima](https://github.com/abiosoft/colima) がインストールされている必要があります。

## セキュリティについて

このダッシュボードは **localhost 専用のローカル開発ツール** です。認証は実装していません。

- 開発/本番サーバーとも `127.0.0.1` にのみバインドします (LAN からは到達不可)
- `/api/*` への Host ヘッダを検証し、DNS リバインディング攻撃を防ぎます
- 状態変更を伴う操作 (VM の start/stop/restart) には `Sec-Fetch-Site` による CSRF 対策があります
- 実行可能な外部コマンドは allowlist で固定されており、任意コマンド実行はできません
- 破壊的な操作 (image/volume の削除等) はダッシュボードから実行せず、コピー可能なコマンド文字列の提示に留めています

## 技術構成

- [Next.js](https://nextjs.org) (App Router) + React + TypeScript + Tailwind CSS
- 追加の状態管理・データ取得ライブラリは使用せず、Route Handler + 自前ポーリングフックのみで構成
- Docker とは Engine API を Unix ソケット経由で直接やり取りし、`docker` CLI には依存しません

## License

[MIT](./LICENSE)
