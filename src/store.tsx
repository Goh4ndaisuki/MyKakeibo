import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entry, EntryInput, EntryType, Settings, StampedSettings, SyncState } from '../shared/types';
import * as db from './db';
import { DEFAULT_SETTINGS } from './defaults';
import { SyncEngine } from './sync';
import { byNewest, tkey, uid, ymOf } from './utils';

interface Store {
  ready: boolean;
  error: string | null;
  entries: Entry[];
  /** 月ごとの記録（新しい順）。集計のたびに全件を走査しないための索引 */
  byMonth: ReadonlyMap<string, Entry[]>;
  settings: Settings;
  sync: SyncState;
  syncNow(): Promise<void>;
  addEntry(input: EntryInput): Promise<void>;
  updateEntry(id: string, input: EntryInput): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  setSettings(next: Settings): Promise<void>;
  renameCategory(type: EntryType, from: string, to: string): Promise<void>;
  renameTag(type: EntryType, cat: string, from: string, to: string): Promise<void>;
  /** 復元（サーバーも置き換え。オンライン必須） */
  replaceAll(entries: Entry[], settings: Settings): Promise<void>;
  /** 全削除（サーバーも削除。オンライン必須） */
  wipe(): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider の外で useStore が呼ばれました');
  return s;
}

const clone = <T,>(v: T): T => structuredClone(v);

/** バックアップファイル（現行版・旧版）を現在の形式にそろえる */
export function normalizeBackup(d: Partial<Settings> & { entries?: Partial<Entry>[] }): { entries: Entry[]; settings: Settings } {
  const categories = d.categories ?? clone(DEFAULT_SETTINGS.categories);
  let tags = d.tags;
  if (!tags) {
    tags = {};
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS.tags)) {
      const [type, cat] = k.split(':') as [EntryType, string];
      if (categories[type]?.includes(cat)) tags[k] = [...v];
    }
  }
  const now = Date.now();
  const entries: Entry[] = (d.entries ?? [])
    .filter((e): e is Partial<Entry> & { date: string; amount: number } =>
      typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.amount === 'number' && e.deleted !== true)
    .map(e => ({
      id: e.id && /^[A-Za-z0-9_-]{1,64}$/.test(e.id) ? e.id : uid(),
      type: e.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.round(e.amount)),
      category: e.category ?? 'その他',
      tag: e.tag ?? '',
      date: e.date,
      ym: ymOf(e.date),
      memo: e.memo ?? '',
      createdAt: e.createdAt ?? 0,
      updatedAt: e.updatedAt ?? now,
      deleted: false
    }));
  return { entries, settings: { categories, tags, budget: d.budget ?? 0 } };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [stamped, setStamped] = useState<StampedSettings>({ value: DEFAULT_SETTINGS, updatedAt: 0 });
  const [sync, setSync] = useState<SyncState>({ kind: 'synced', at: null });
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  /** 端末内 DB から読み直す（サーバーの変更を取り込んだあと） */
  const reload = useCallback(async () => {
    const [list, s] = await Promise.all([db.getAllEntries(), db.getSettings()]);
    setEntries(list);
    if (s) setStamped(s);
  }, []);

  const engine = useMemo(() => new SyncEngine(reload), [reload]);
  useEffect(() => engine.subscribe(setSync), [engine]);

  // 起動：端末内 DB から読み込んで画面を出し、裏でサーバーと同期
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let s = await db.getSettings();
        if (!s) {
          s = { value: clone(DEFAULT_SETTINGS), updatedAt: 0 };
          await db.initSettings(s);
        }
        const list = await db.getAllEntries();
        if (cancelled) return;
        setStamped(s);
        setEntries(list);
        setReady(true);
        engine.start();
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    navigator.storage?.persist?.().catch(() => undefined);
    return () => { cancelled = true; };
  }, [engine]);

  const byMonth = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) {
      const arr = m.get(e.ym);
      if (arr) arr.push(e); else m.set(e.ym, [e]);
    }
    for (const arr of m.values()) arr.sort(byNewest);
    return m;
  }, [entries]);

  /** 記録を保存して画面に反映し、同期を予約する */
  const commit = useCallback(async (changed: Entry[]) => {
    if (!changed.length) return;
    await db.saveEntries(changed);
    const map = new Map(changed.map(e => [e.id, e]));
    setEntries(prev => {
      const kept = prev.filter(e => !map.has(e.id));
      return [...kept, ...changed.filter(e => !e.deleted)];
    });
    engine.schedule();
  }, [engine]);

  const addEntry = useCallback(async (input: EntryInput) => {
    const now = Date.now();
    await commit([{ ...input, id: uid(), ym: ymOf(input.date), createdAt: now, updatedAt: now, deleted: false }]);
  }, [commit]);

  const updateEntry = useCallback(async (id: string, input: EntryInput) => {
    const old = entriesRef.current.find(x => x.id === id);
    if (!old) return;
    await commit([{ ...old, ...input, ym: ymOf(input.date), updatedAt: Date.now() }]);
  }, [commit]);

  const deleteEntry = useCallback(async (id: string) => {
    const old = entriesRef.current.find(x => x.id === id);
    if (!old) return;
    await commit([{ ...old, deleted: true, updatedAt: Date.now() }]);
  }, [commit]);

  const setSettings = useCallback(async (next: Settings) => {
    const s: StampedSettings = { value: next, updatedAt: Date.now() };
    await db.saveSettings(s);
    setStamped(s);
    engine.schedule();
  }, [engine]);

  /** 条件に合う記録を一括で書き換える（カテゴリ名・タグ名の変更用） */
  const rewrite = useCallback(async (match: (e: Entry) => boolean, patch: Partial<Entry>) => {
    const now = Date.now();
    await commit(entriesRef.current.filter(match).map(e => ({ ...e, ...patch, updatedAt: now })));
  }, [commit]);

  const settings = stamped.value;

  const renameCategory = useCallback(async (type: EntryType, from: string, to: string) => {
    const next = clone(settings);
    next.categories[type] = next.categories[type].map(c => (c === from ? to : c));
    next.tags[tkey(type, to)] = next.tags[tkey(type, from)] ?? [];
    delete next.tags[tkey(type, from)];
    await setSettings(next);
    await rewrite(e => e.type === type && e.category === from, { category: to });
  }, [settings, setSettings, rewrite]);

  const renameTag = useCallback(async (type: EntryType, cat: string, from: string, to: string) => {
    const next = clone(settings);
    next.tags[tkey(type, cat)] = (next.tags[tkey(type, cat)] ?? []).map(t => (t === from ? to : t));
    await setSettings(next);
    await rewrite(e => e.type === type && e.category === cat && e.tag === from, { tag: to });
  }, [settings, setSettings, rewrite]);

  const replaceAll = useCallback(async (list: Entry[], s: Settings) => {
    const res = await engine.replace(list, s);
    setEntries(res.entries);
    setStamped(res.settings);
  }, [engine]);

  const wipe = useCallback(async () => {
    const s = await engine.wipe(clone(DEFAULT_SETTINGS));
    setEntries([]);
    setStamped(s);
  }, [engine]);

  const syncNow = useCallback(() => engine.syncNow(), [engine]);

  const value = useMemo<Store>(() => ({
    ready, error, entries, byMonth, settings, sync, syncNow,
    addEntry, updateEntry, deleteEntry, setSettings, renameCategory, renameTag, replaceAll, wipe
  }), [ready, error, entries, byMonth, settings, sync, syncNow, addEntry, updateEntry, deleteEntry, setSettings, renameCategory, renameTag, replaceAll, wipe]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

const EMPTY: Entry[] = [];
/** 指定月の記録（新しい順） */
export function useMonth(ym: string): Entry[] {
  return useStore().byMonth.get(ym) ?? EMPTY;
}
