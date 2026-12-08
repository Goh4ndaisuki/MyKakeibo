/** API に届いたデータの検証。不正な値は D1 に書き込まない */
import type { Entry, Settings, StampedSettings } from '../shared/types';

export class BadRequest extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, name: string): string => {
  if (typeof v !== 'string' || v.length > max) throw new BadRequest(`${name} が不正です`);
  return v;
};
const int = (v: unknown, min: number, max: number, name: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new BadRequest(`${name} が不正です`);
  return Math.round(v);
};

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** 端末の時計が大きく進んでいても「後勝ち」で永遠に勝たないよう、未来の日時はサーバー時刻に丸める */
const FUTURE_SKEW_MS = 5 * 60 * 1000;

export function parseEntry(v: unknown, now: number): Entry {
  if (!isObj(v)) throw new BadRequest('記録の形式が不正です');
  const id = str(v.id, 64, 'id');
  if (!ID_RE.test(id)) throw new BadRequest('id が不正です');
  if (v.type !== 'expense' && v.type !== 'income') throw new BadRequest('type が不正です');
  const date = str(v.date, 10, 'date');
  if (!DATE_RE.test(date)) throw new BadRequest('date が不正です');
  let updatedAt = int(v.updatedAt, 0, Number.MAX_SAFE_INTEGER, 'updatedAt');
  if (updatedAt > now + FUTURE_SKEW_MS) updatedAt = now;
  const deleted = v.deleted === true;
  const e: Entry = {
    id,
    type: v.type,
    amount: int(v.amount, 0, 999_999_999, 'amount'),
    category: str(v.category, 50, 'category'),
    tag: str(v.tag ?? '', 50, 'tag'),
    date,
    ym: date.slice(0, 7), // 端末の値は信用せず日付から作り直す
    memo: str(v.memo ?? '', 200, 'memo'),
    createdAt: int(v.createdAt ?? 0, 0, Number.MAX_SAFE_INTEGER, 'createdAt'),
    updatedAt,
    deleted
  };
  // 削除済みの記録は中身を保存しない（金額・メモなどを消す）
  return deleted ? { ...e, amount: 0, category: '', tag: '', memo: '' } : e;
}

export function parseSettings(v: unknown): Settings {
  if (!isObj(v) || !isObj(v.categories) || !isObj(v.tags)) throw new BadRequest('設定の形式が不正です');
  const list = (a: unknown, name: string): string[] => {
    if (!Array.isArray(a) || a.length > 200) throw new BadRequest(`${name} が不正です`);
    return a.map(x => str(x, 50, name));
  };
  const tags: Record<string, string[]> = {};
  const tagKeys = Object.keys(v.tags);
  if (tagKeys.length > 500) throw new BadRequest('tags が多すぎます');
  for (const k of tagKeys) tags[str(k, 80, 'tags')] = list(v.tags[k], 'tags');
  return {
    categories: { expense: list(v.categories.expense, 'categories'), income: list(v.categories.income, 'categories') },
    tags,
    budget: int(v.budget ?? 0, 0, 99_999_999_999, 'budget')
  };
}

export function parseStampedSettings(v: unknown, now: number): StampedSettings {
  if (!isObj(v)) throw new BadRequest('設定の形式が不正です');
  let updatedAt = int(v.updatedAt, 0, Number.MAX_SAFE_INTEGER, 'updatedAt');
  if (updatedAt > now + FUTURE_SKEW_MS) updatedAt = now;
  return { value: parseSettings(v.value), updatedAt };
}

export function parseEntries(v: unknown, now: number, max: number): Entry[] {
  if (!Array.isArray(v)) throw new BadRequest('entries が不正です');
  if (v.length > max) throw new BadRequest(`一度に送れる記録は ${max} 件までです`);
  return v.map(x => parseEntry(x, now));
}
