/**
 * 家計簿 Worker のエントリーポイント。
 *   /api/*  … 同期 API（Cloudflare Access の認証を確認してから処理）
 *   それ以外 … ビルドした画面ファイル（dist/）を配信
 */
import type { ApiError } from '../shared/types';
import { authenticate } from './auth';
import { pull, push, replaceAppend, replaceBegin, wipeAll } from './sync';
import type { Env } from './types';
import { BadRequest, parseEntries, parseSettings, parseStampedSettings } from './validate';

// 無料プランの Worker は 1 リクエストあたりの CPU 時間が約 10ms まで。
// 送信は 1,000 件まで（端末側は 300 件ずつ送る）に抑え、JSON の解析・検証が重くならないようにする
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_PUSH = 1000;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
const fail = (status: number, error: string) => json({ error } satisfies ApiError, status);

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const len = Number(request.headers.get('content-length') ?? 0);
  if (len > MAX_BODY_BYTES) throw new BadRequest('送信データが大きすぎます');
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new BadRequest('送信データが大きすぎます');
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new BadRequest('JSON の形式が不正です');
  }
}

export async function handleApi(request: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;

  // ログインし直し用：Access のログイン画面を通ったあと、アプリのトップに戻す
  if (route === 'GET /api/login') {
    const auth = await authenticate(request, env, fetcher);
    if (!auth.ok) return fail(auth.status, auth.reason);
    return Response.redirect(new URL('/', url).toString(), 302);
  }

  const auth = await authenticate(request, env, fetcher);
  if (!auth.ok) return fail(auth.status, auth.reason);

  // 書き込み系は同じオリジンからのリクエストだけを受け付ける（他サイトからの不正送信対策）
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return fail(403, '許可されていない送信元です');
  }

  const now = Date.now();
  try {
    switch (route) {
      case 'GET /api/me':
        return json({ email: auth.email });

      case 'GET /api/sync': {
        const since = Number(url.searchParams.get('since') ?? 0);
        if (!Number.isInteger(since) || since < 0) throw new BadRequest('since が不正です');
        const after = url.searchParams.get('after');
        return json(await pull(env.DB, since, after));
      }

      case 'POST /api/sync': {
        const body = await readJson(request);
        const entries = parseEntries(body.entries ?? [], now, MAX_PUSH);
        const settings = body.settings === undefined ? undefined : parseStampedSettings(body.settings, now);
        return json(await push(env.DB, entries, settings));
      }

      case 'POST /api/replace/begin': {
        const body = await readJson(request);
        return json(await replaceBegin(env.DB, parseSettings(body.settings), now));
      }

      case 'POST /api/replace/append': {
        const body = await readJson(request);
        const entries = parseEntries(body.entries, now, MAX_PUSH);
        const updatedAt = body.updatedAt;
        if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt > now + 60_000) throw new BadRequest('updatedAt が不正です');
        return json(await replaceAppend(env.DB, entries, updatedAt));
      }

      case 'DELETE /api/all':
        return json(await wipeAll(env.DB, now));

      default:
        return fail(404, '見つかりません');
    }
  } catch (e) {
    if (e instanceof BadRequest) return fail(400, e.message);
    console.error('API error', route, e);
    return fail(500, 'サーバーで問題が起きました');
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  }
};
