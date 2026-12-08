/**
 * Cloudflare Access の認証トークン（JWT）を検証する。
 * Access がアプリの前に立っていても、設定漏れに備えて Worker 側でも必ず確認する。
 * 外部ライブラリを使わず、Workers 標準の Web Crypto（RS256）で検証する。
 */

export interface AuthEnv {
  /** https://<チーム名>.cloudflareaccess.com */
  TEAM_DOMAIN?: string;
  /** Access アプリケーションの AUD タグ */
  POLICY_AUD?: string;
  /** ローカル開発専用。`.dev.vars` に DEV_AUTH_BYPASS="1" を書いたときだけ検証を省く */
  DEV_AUTH_BYPASS?: string;
}

interface Jwk extends JsonWebKey { kid?: string }
interface JwtHeader { alg?: string; kid?: string }
interface JwtPayload { aud?: string | string[]; iss?: string; exp?: number; nbf?: number; email?: string }

export type AuthResult = { ok: true; email: string | null } | { ok: false; status: number; reason: string };

// 公開鍵はしばらくキャッシュ（鍵は定期的に入れ替わるため、見つからなければ取り直す）
let keyCache: { url: string; at: number; keys: Jwk[] } | null = null;
const KEY_TTL_MS = 60 * 60 * 1000;

async function getKeys(teamDomain: string, fetcher: typeof fetch, force = false): Promise<Jwk[]> {
  const url = `${teamDomain}/cdn-cgi/access/certs`;
  if (!force && keyCache && keyCache.url === url && Date.now() - keyCache.at < KEY_TTL_MS) return keyCache.keys;
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`公開鍵を取得できません (${res.status})`);
  const body = (await res.json()) as { keys?: Jwk[] };
  keyCache = { url, at: Date.now(), keys: body.keys ?? [] };
  return keyCache.keys;
}

// 取り込み済みの公開鍵を再利用し、リクエストごとの CPU 時間を減らす
const importedKeys = new Map<string, Promise<CryptoKey>>();
function importKey(jwk: Jwk): Promise<CryptoKey> {
  const id = `${jwk.kid ?? ''}:${jwk.n ?? ''}`;
  let p = importedKeys.get(id);
  if (!p) {
    p = crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    importedKeys.set(id, p);
  }
  return p;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const decodeJson = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64urlToBytes(s))) as T;

/** JWT を検証する。fetcher はテスト用に差し替え可能 */
export async function verifyAccessJwt(
  token: string,
  env: AuthEnv,
  fetcher: typeof fetch = fetch,
  now: number = Date.now()
): Promise<AuthResult> {
  const teamDomain = (env.TEAM_DOMAIN ?? '').replace(/\/+$/, '');
  const aud = env.POLICY_AUD ?? '';
  if (!teamDomain || !aud) return { ok: false, status: 500, reason: 'TEAM_DOMAIN / POLICY_AUD が設定されていません' };

  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, status: 401, reason: '不正なトークン' };
  const [h, p, sig] = parts as [string, string, string];

  let header: JwtHeader, payload: JwtPayload;
  try { header = decodeJson<JwtHeader>(h); payload = decodeJson<JwtPayload>(p); }
  catch { return { ok: false, status: 401, reason: '不正なトークン' }; }
  if (header.alg !== 'RS256') return { ok: false, status: 401, reason: '未対応の署名方式' };

  let keys = await getKeys(teamDomain, fetcher);
  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) { keys = await getKeys(teamDomain, fetcher, true); jwk = keys.find(k => k.kid === header.kid); }
  if (!jwk) return { ok: false, status: 401, reason: '署名鍵が見つかりません' };

  const key = await importKey(jwk);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!valid) return { ok: false, status: 401, reason: '署名が正しくありません' };

  const sec = Math.floor(now / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (!auds.includes(aud)) return { ok: false, status: 401, reason: '対象アプリが違います' };
  if (payload.iss !== teamDomain) return { ok: false, status: 401, reason: '発行元が違います' };
  if (typeof payload.exp !== 'number' || payload.exp < sec - 60) return { ok: false, status: 401, reason: 'ログインの有効期限切れ' };
  if (typeof payload.nbf === 'number' && payload.nbf > sec + 60) return { ok: false, status: 401, reason: 'トークンがまだ有効ではありません' };

  return { ok: true, email: payload.email ?? null };
}

export async function authenticate(request: Request, env: AuthEnv, fetcher: typeof fetch = fetch): Promise<AuthResult> {
  // ローカル開発（wrangler dev）では Access が前にいないため、明示的に許可したときだけ省略する
  if (env.DEV_AUTH_BYPASS === '1') {
    const host = new URL(request.url).hostname;
    if (host === 'localhost' || host === '127.0.0.1') return { ok: true, email: 'dev@localhost' };
  }
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return { ok: false, status: 401, reason: 'ログインが必要です' };
  try {
    return await verifyAccessJwt(token, env, fetcher);
  } catch (e) {
    return { ok: false, status: 503, reason: e instanceof Error ? e.message : '認証の確認に失敗しました' };
  }
}
