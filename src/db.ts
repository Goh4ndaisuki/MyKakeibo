/**
 * 端末内のデータベース（IndexedDB）。オフラインでも使えるよう、D1 の控えを持つ。
 *
 * ストア構成（バージョン 2）
 *   entries  : 有効な記録（keyPath=id, index: ym, date）
 *   settings : カテゴリ・タグ・予算（key='main'、updatedAt 付き）
 *   outbox   : まだサーバーに送っていない変更（key='e:<id>' または 's:main'）
 *   meta     : 同期の位置（取り込み済みの変更番号）・最終同期日時
 *
 * 画面からの変更は「entries/settings の更新」と「outbox への追加」を同じトランザクションで行うため、
 * 途中でアプリが閉じても、変更が送られずに消えることはない。
 */
import type { Entry, Settings, StampedSettings } from '../shared/types';

const DB_NAME = 'kakeibo';
const DB_VERSION = 2;
const ENTRIES = 'entries';
const SETTINGS = 'settings';
const OUTBOX = 'outbox';
const META = 'meta';
const MAIN = 'main';

export type OutboxItem =
  | { key: string; kind: 'entry'; data: Entry }
  | { key: 'scope:main'; kind: 'settings'; data: StampedSettings };

export interface SyncCursor { rev: number; after: string | null }
interface MetaRow { key: string; value: unknown }

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = ev => {
      const db = req.result;
      const tx = req.transaction;
      if (ev.oldVersion < 1) {
        const s = db.createObjectStore(ENTRIES, { keyPath: 'id' });
        s.createIndex('ym', 'ym');
        s.createIndex('date', 'date');
        db.createObjectStore(SETTINGS, { keyPath: 'key' });
      }
      if (ev.oldVersion < 2) {
        db.createObjectStore(OUTBOX, { keyPath: 'key' });
        db.createObjectStore(META, { keyPath: 'key' });
        // 端末内保存版（v1）のデータがあれば、同期用の項目を補って送信待ちにする
        if (ev.oldVersion >= 1 && tx) {
          const now = Date.now();
          const outbox = tx.objectStore(OUTBOX);
          tx.objectStore(ENTRIES).openCursor().onsuccess = e => {
            const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
            if (!c) return;
            const v = c.value as Entry;
            const next: Entry = { ...v, updatedAt: v.updatedAt ?? (v.createdAt || now), deleted: false };
            c.update(next);
            outbox.put({ key: `e:${next.id}`, kind: 'entry', data: next } satisfies OutboxItem);
            c.continue();
          };
          tx.objectStore(SETTINGS).get(MAIN).onsuccess = e => {
            const row = (e.target as IDBRequest<(Settings & { key: string; updatedAt?: number }) | undefined>).result;
            if (!row) return;
            const { key: _k, updatedAt: _u, ...value } = row;
            const stamped: StampedSettings = { value, updatedAt: now };
            tx.objectStore(SETTINGS).put({ key: MAIN, ...stamped });
            outbox.put({ key: 'scope:main', kind: 'settings', data: stamped } satisfies OutboxItem);
          };
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('データベースが別のタブで使用中です。ほかのタブを閉じてください'));
  });
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** 読み書きトランザクションを実行し、確定まで待つ。fn の戻り値を返す */
async function write<T>(stores: string[], fn: (tx: IDBTransaction) => T): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    let out: T;
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('保存が中断されました'));
    out = fn(tx);
  });
}

const entryKey = (id: string) => `e:${id}`;

// ---------- 読み込み ----------

export async function getAllEntries(): Promise<Entry[]> {
  const db = await openDB();
  return request(db.transaction(ENTRIES).objectStore(ENTRIES).getAll() as IDBRequest<Entry[]>);
}

export async function getSettings(): Promise<StampedSettings | null> {
  const db = await openDB();
  const row = await request(db.transaction(SETTINGS).objectStore(SETTINGS).get(MAIN) as IDBRequest<(StampedSettings & { key: string }) | undefined>);
  return row ? { value: row.value, updatedAt: row.updatedAt } : null;
}

export async function getOutbox(): Promise<OutboxItem[]> {
  const db = await openDB();
  return request(db.transaction(OUTBOX).objectStore(OUTBOX).getAll() as IDBRequest<OutboxItem[]>);
}

export async function countOutbox(): Promise<number> {
  const db = await openDB();
  return request(db.transaction(OUTBOX).objectStore(OUTBOX).count());
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  const row = await request(db.transaction(META).objectStore(META).get(key) as IDBRequest<MetaRow | undefined>);
  return row?.value as T | undefined;
}

export function setMeta(key: string, value: unknown): Promise<void> {
  return write([META], tx => { tx.objectStore(META).put({ key, value } satisfies MetaRow); });
}

// ---------- 画面からの変更（保存＋送信待ち） ----------

/** 記録を保存（追加・更新・削除）し、送信待ちに入れる */
export function saveEntries(list: Entry[]): Promise<void> {
  return write([ENTRIES, OUTBOX], tx => {
    const es = tx.objectStore(ENTRIES), ob = tx.objectStore(OUTBOX);
    for (const e of list) {
      if (e.deleted) es.delete(e.id); else es.put(e);
      ob.put({ key: entryKey(e.id), kind: 'entry', data: e } satisfies OutboxItem);
    }
  });
}

/** 設定を保存し、送信待ちに入れる */
export function saveSettings(s: StampedSettings): Promise<void> {
  return write([SETTINGS, OUTBOX], tx => {
    tx.objectStore(SETTINGS).put({ key: MAIN, ...s });
    tx.objectStore(OUTBOX).put({ key: 'scope:main', kind: 'settings', data: s } satisfies OutboxItem);
  });
}

/** 初回起動時の初期設定（updatedAt=0 なのでサーバーの設定があればそちらが優先される。送信はしない） */
export function initSettings(s: StampedSettings): Promise<void> {
  return write([SETTINGS], tx => { tx.objectStore(SETTINGS).put({ key: MAIN, ...s }); });
}

// ---------- 同期 ----------

/** 送信に成功した変更を送信待ちから消す。送信中に再度変更されたものは残す */
export function removeSent(sent: OutboxItem[]): Promise<void> {
  return write([OUTBOX], tx => {
    const ob = tx.objectStore(OUTBOX);
    for (const item of sent) {
      ob.get(item.key).onsuccess = e => {
        const cur = (e.target as IDBRequest<OutboxItem | undefined>).result;
        if (cur && cur.data.updatedAt === item.data.updatedAt) ob.delete(item.key);
      };
    }
  });
}

/**
 * サーバーから受け取った変更を反映する。
 * まだ送っていない、より新しい端末側の変更がある記録は上書きしない（後勝ち）。
 * 戻り値：画面の再読み込みが必要か
 */
export function applyRemote(entries: Entry[], settings: StampedSettings | null, cursor: SyncCursor): Promise<boolean> {
  let changed = false;
  return write([ENTRIES, SETTINGS, OUTBOX, META], tx => {
    const es = tx.objectStore(ENTRIES), ss = tx.objectStore(SETTINGS), ob = tx.objectStore(OUTBOX);
    for (const remote of entries) {
      ob.get(entryKey(remote.id)).onsuccess = e => {
        const pending = (e.target as IDBRequest<OutboxItem | undefined>).result;
        if (pending && pending.data.updatedAt > remote.updatedAt) return;
        if (pending) ob.delete(pending.key); // サーバー側の方が新しい：端末の未送信分は取り下げる
        if (remote.deleted) es.delete(remote.id); else es.put(remote);
        changed = true;
      };
    }
    if (settings) {
      ss.get(MAIN).onsuccess = e => {
        const local = (e.target as IDBRequest<(StampedSettings & { key: string }) | undefined>).result;
        if (local && local.updatedAt > settings.updatedAt) return;
        ss.put({ key: MAIN, ...settings });
        changed = true;
      };
    }
    tx.objectStore(META).put({ key: 'cursor', value: cursor } satisfies MetaRow);
  }).then(() => changed);
}

/** 復元・全削除：端末のデータをすべて置き換え、送信待ちも消す（サーバー側の置き換えが済んだ後に呼ぶ） */
export function replaceAllLocal(entries: Entry[], settings: StampedSettings, cursor: SyncCursor): Promise<void> {
  return write([ENTRIES, SETTINGS, OUTBOX, META], tx => {
    const es = tx.objectStore(ENTRIES);
    es.clear();
    for (const e of entries) es.put(e);
    tx.objectStore(SETTINGS).put({ key: MAIN, ...settings });
    tx.objectStore(OUTBOX).clear();
    tx.objectStore(META).put({ key: 'cursor', value: cursor } satisfies MetaRow);
  });
}
