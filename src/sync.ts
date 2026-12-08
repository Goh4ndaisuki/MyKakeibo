/**
 * サーバー（Cloudflare Worker + D1）との同期。
 *
 *   1. 送信：送信待ち（outbox）の変更をまとめて POST /api/sync
 *   2. 取り込み：前回の位置以降の変更を GET /api/sync で受け取り、端末に反映
 *
 * 起動時・記録した直後（少し待ってまとめて）・通信回復時・アプリに戻ったときに自動で実行する。
 */
import type { Entry, PullResponse, PushBody, PushResponse, ReplaceResponse, Settings, SyncState } from '../shared/types';
import * as db from './db';

/** ログインが切れている（Cloudflare Access のログイン画面へ転送された） */
export class LoginRequired extends Error {}
/** 通信できない */
export class Offline extends Error {}

/** 1 回に送る件数（無料プランの Worker の CPU 時間の上限に余裕を持って収まる量） */
const PUSH_CHUNK = 300;

/** API 呼び出し。Access のログイン切れは転送（リダイレクト）として返ってくるので、追いかけずに判定する */
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!navigator.onLine) throw new Offline();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      redirect: 'manual',
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Offline();
  }
  if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) throw new LoginRequired();
  if (!res.ok) {
    let msg = `サーバーエラー (${res.status})`;
    try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* JSON でない */ }
    throw new Error(msg);
  }
  const type = res.headers.get('content-type') ?? '';
  // Access のログイン画面（HTML）が返ってきた場合もログイン切れとみなす
  if (!type.includes('application/json')) throw new LoginRequired();
  return (await res.json()) as T;
}

export const fetchMe = () => api<{ email: string | null }>('GET', '/api/me');

/** ログインし直す：Service Worker を通さずにサーバーへ移動し、Access のログイン画面を出す */
export const relogin = () => { window.location.href = '/api/login'; };

type Listener = (s: SyncState) => void;

export class SyncEngine {
  private state: SyncState = { kind: 'synced', at: null };
  private listeners = new Set<Listener>();
  private running: Promise<void> | null = null;
  private again = false;
  private timer: number | undefined;
  private started = false;

  /** サーバーから変更を取り込んだときに呼ばれる（画面の再読み込み用） */
  constructor(private onRemoteChange: () => Promise<void>) {}

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => { this.listeners.delete(fn); };
  }
  getState(): SyncState { return this.state; }
  private set(s: SyncState) { this.state = s; for (const fn of this.listeners) fn(s); }

  start(): void {
    if (this.started) return;
    this.started = true;
    window.addEventListener('online', () => void this.syncNow());
    window.addEventListener('offline', () => void this.refreshIdle());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.syncNow(); });
    void db.getMeta<number>('lastSyncAt').then(at => { if (this.state.kind === 'synced') this.set({ kind: 'synced', at: at ?? null }); });
    void this.syncNow();
  }

  /** 記録した直後に呼ぶ。続けて入力しても通信が1回で済むよう少し待つ */
  schedule(delay = 800): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.syncNow(), delay);
    void this.refreshIdle();
  }

  /** 同期中でなければ、未送信件数に応じて表示を更新 */
  private async refreshIdle(): Promise<void> {
    if (this.running) return;
    const count = await db.countOutbox();
    if (!navigator.onLine) this.set({ kind: 'offline', count });
    else if (count > 0 && this.state.kind !== 'login' && this.state.kind !== 'error') this.set({ kind: 'pending', count });
  }

  /** 今すぐ同期（実行中なら、終わったあとにもう1回実行） */
  syncNow(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      do {
        this.again = false;
        await this.runOnce();
      } while (this.again);
    })().finally(() => { this.running = null; });
    return this.running;
  }

  private async runOnce(): Promise<void> {
    if (!navigator.onLine) { this.set({ kind: 'offline', count: await db.countOutbox() }); return; }
    this.set({ kind: 'syncing' });
    try {
      // 1. 送信
      const outbox = await db.getOutbox();
      const entries = outbox.flatMap(i => (i.kind === 'entry' ? [i] : []));
      const settings = outbox.find(i => i.kind === 'settings');
      for (let i = 0; i < Math.max(entries.length, settings ? 1 : 0); i += PUSH_CHUNK) {
        const chunk = entries.slice(i, i + PUSH_CHUNK);
        const body: PushBody = { entries: chunk.map(c => c.data) };
        const sent: db.OutboxItem[] = [...chunk];
        if (i === 0 && settings) { body.settings = settings.data; sent.push(settings); }
        await api<PushResponse>('POST', '/api/sync', body);
        await db.removeSent(sent);
      }
      // 2. 取り込み
      let cursor = (await db.getMeta<db.SyncCursor>('cursor')) ?? { rev: 0, after: null };
      let changed = false;
      for (;;) {
        const q = new URLSearchParams({ since: String(cursor.rev) });
        if (cursor.after) q.set('after', cursor.after);
        const res = await api<PullResponse>('GET', `/api/sync?${q}`);
        cursor = { rev: res.rev, after: res.after };
        if (await db.applyRemote(res.entries, res.settings, cursor)) changed = true;
        if (!res.more) break;
      }
      if (changed) await this.onRemoteChange();
      const at = Date.now();
      await db.setMeta('lastSyncAt', at);
      const left = await db.countOutbox();
      this.set(left ? { kind: 'pending', count: left } : { kind: 'synced', at });
    } catch (e) {
      const count = await db.countOutbox();
      if (e instanceof LoginRequired) this.set({ kind: 'login', count });
      else if (e instanceof Offline) this.set({ kind: 'offline', count });
      else this.set({ kind: 'error', count, message: e instanceof Error ? e.message : String(e) });
    }
  }

  /**
   * 復元：サーバーの全データを置き換えてから、端末も同じ内容にする（オンライン必須）。
   * 記録は 300 件ずつ送る。途中で失敗した場合はエラーにし、端末側は元のまま残す（もう一度実行すればやり直せる）
   */
  async replace(entries: Entry[], settings: Settings): Promise<{ entries: Entry[]; settings: { value: Settings; updatedAt: number } }> {
    if (this.running) await this.running;
    const begin = await api<ReplaceResponse>('POST', '/api/replace/begin', { settings });
    const rows = entries.filter(e => !e.deleted);
    let rev = begin.rev;
    try {
      for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
        const r = await api<ReplaceResponse>('POST', '/api/replace/append', { entries: rows.slice(i, i + PUSH_CHUNK), updatedAt: begin.updatedAt });
        rev = r.rev;
      }
    } catch (e) {
      if (e instanceof LoginRequired || e instanceof Offline) throw e;
      throw new Error('復元が途中で止まりました。通信できる場所で、もう一度「バックアップから復元」を実行してください');
    }
    const local = rows.map(e => ({ ...e, updatedAt: begin.updatedAt }));
    const stamped = { value: settings, updatedAt: begin.updatedAt };
    await db.replaceAllLocal(local, stamped, { rev, after: null });
    await db.setMeta('lastSyncAt', Date.now());
    this.set({ kind: 'synced', at: Date.now() });
    return { entries: local, settings: stamped };
  }

  /** 全削除：サーバーと端末の両方を空にする（オンライン必須） */
  async wipe(defaults: Settings): Promise<{ value: Settings; updatedAt: number }> {
    if (this.running) await this.running;
    const res = await api<ReplaceResponse>('DELETE', '/api/all');
    const stamped = { value: defaults, updatedAt: res.updatedAt };
    await db.replaceAllLocal([], stamped, { rev: res.rev, after: null });
    this.set({ kind: 'synced', at: Date.now() });
    return stamped;
  }
}
