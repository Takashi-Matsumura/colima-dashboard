/**
 * このダッシュボードは localhost 専用ツール (認証なし)。
 * DNS リバインディング対策として、/api/* への Host ヘッダを検証する。
 * リバインディング攻撃は Host ヘッダを偽装できないため、これで防げる。
 *
 * Phase 4 で VM 操作 (POST /api/actions) を追加したため、CSRF 対策として
 * 状態変更を伴うメソッドには Sec-Fetch-Site の検証も加える。ブラウザは
 * fetch/XHR/フォーム送信に必ずこのヘッダを付与し、偽装できない。
 * ヘッダ自体が無いリクエスト (同一マシン上の curl 等) は、Host 検証で
 * 既に localhost に限定されているため許可する。
 *
 * 注意: middleware.ts は Next.js 16 で非推奨・proxy.ts に改名された
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md)。
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ALLOWED_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (!ALLOWED_HOST.test(host)) {
    return new NextResponse("Forbidden: this dashboard only accepts localhost requests.", { status: 403 });
  }

  if (STATE_CHANGING_METHODS.has(request.method)) {
    const secFetchSite = request.headers.get("sec-fetch-site");
    if (secFetchSite && secFetchSite !== "same-origin") {
      return new NextResponse("Forbidden: cross-site requests are not allowed.", { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
