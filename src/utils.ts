import { EMOJI } from './defaults';
import type { Entry, EntryType } from '../shared/types';

export const yen = (n: number): string => '¥' + Math.round(n).toLocaleString('ja-JP');
export const signed = (n: number): string => (n < 0 ? '−' : '') + yen(Math.abs(n));
export const pad = (n: number): string => String(n).padStart(2, '0');

export const todayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const ymOf = (date: string): string => date.slice(0, 7);
export const currentYm = (): string => ymOf(todayStr());

/** 'YYYY-MM' を delta か月ずらす */
export function addMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const monthNum = (ym: string): number => Number(ym.slice(5, 7));
export const ymLabel = (ym: string): string => `${ym.slice(0, 4)}年${monthNum(ym)}月`;
export const daysInMonth = (ym: string): number => {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return new Date(y, m, 0).getDate();
};

export const WD = ['日', '月', '火', '水', '木', '金', '土'] as const;
export function dayLabel(date: string, withMonth = true): string {
  const d = new Date(date + 'T00:00:00');
  return `${d.getMonth() + 1}${withMonth ? '/' : '月'}${d.getDate()}${withMonth ? '' : '日'}（${WD[d.getDay()]}）`;
}

export const emo = (cat: string): string => EMOJI[cat] ?? '🏷️';
export const tkey = (type: EntryType, cat: string): string => `${type}:${cat}`;
export const TYPE_JA: Record<EntryType, string> = { expense: '支出', income: '収入' };

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export interface Totals { inc: number; exp: number; bal: number }
export function totals(list: readonly Entry[]): Totals {
  let inc = 0, exp = 0;
  for (const e of list) {
    if (e.type === 'income') inc += e.amount; else exp += e.amount;
  }
  return { inc, exp, bal: inc - exp };
}
export const sum = (list: readonly Entry[]): number => list.reduce((s, e) => s + e.amount, 0);

/** 新しい順 */
export const byNewest = (a: Entry, b: Entry): number =>
  b.date.localeCompare(a.date) || b.createdAt - a.createdAt;

/** キーごとに金額を合計し、多い順に並べる */
export function groupSum(list: readonly Entry[], key: (e: Entry) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const e of list) { const k = key(e); m.set(k, (m.get(k) ?? 0) + e.amount); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function niceStep(x: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(x || 1)));
  const n = x / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
export const shortYen = (v: number): string =>
  v >= 10000 ? (v / 10000).toLocaleString('ja-JP', { maximumFractionDigits: 1 }) + '万' : v.toLocaleString('ja-JP');

export function downloadFile(name: string, text: string, mime: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const vibrate = (): void => {
  try { navigator.vibrate?.(8); } catch { /* 非対応端末 */ }
};

/** 前月との差。good は「増えると良いか」（収入・収支は true、支出は false） */
export interface Change { diff: number; pct: number | null; dir: 'up' | 'down' | 'flat' }
export function change(cur: number, prev: number): Change {
  const diff = cur - prev;
  return {
    diff,
    pct: prev !== 0 ? Math.round((diff / Math.abs(prev)) * 100) : null,
    dir: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'
  };
}

/**
 * 前月比で比べる「先月の範囲」。
 * 表示中の月が今月なら、先月も同じ日まで（例：12/10 なら 11/1〜11/10）に揃える。途中の月を丸1か月と比べないため
 */
export function prevRange(ym: string): { ym: string; untilDay: number | null; label: string } {
  const p = addMonths(ym, -1);
  if (ym !== currentYm()) return { ym: p, untilDay: null, label: `先月（${monthNum(p)}月）` };
  const day = Math.min(new Date().getDate(), daysInMonth(p));
  return { ym: p, untilDay: day, label: `先月同日まで（${monthNum(p)}/1〜${monthNum(p)}/${day}）` };
}
export const upToDay = (list: readonly Entry[], day: number | null): Entry[] =>
  day === null ? [...list] : list.filter(e => Number(e.date.slice(8, 10)) <= day);
