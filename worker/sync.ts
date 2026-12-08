/**
 * 同期 API の中身（D1 への読み書き）。
 *
 * 変更番号 rev：書き込みのたびに meta.rev を 1 増やし、書いた行にその値を付ける。
 * 端末は「前回受け取った rev より大きい行」だけを取り込む（差分同期）。
 * 増やす処理と書き込みは同じ batch（＝1トランザクション）で行うため、番号の抜けや逆転は起きない。
 */
import { DEFAULT_SETTINGS } from '../shared/defaults';
import type { Entry, PullResponse, PushResponse, ReplaceResponse, Settings, StampedSettings } from '../shared/types';
import type { D1Database, D1PreparedStatement } from './types';

const REV = "(SELECT value FROM meta WHERE key = 'rev')";
const BUMP = "UPDATE meta SET value = value + 1 WHERE key = 'rev'";
/** 1文あたりの行数。D1 は1文に渡せる値が100個までなので 11列×9行＝99個 */
const ROWS_PER_STMT = 9;
/**
 * 取り込み1回あたりの最大件数。
 * 無料プランの Worker は 1 リクエストあたりの CPU 時間が約 10ms までなので、応答の JSON 化が重くならない件数にする
 */
export const PULL_LIMIT = 1000;

interface EntryRow {
  id: string; type: 'expense' | 'income'; amount: number; category: string; tag: string;
  date: string; ym: string; memo: string; created_at: number; updated_at: number; deleted: number; rev: number;
}
interface SettingsRow { value: string; updated_at: number; rev: number }

const toEntry = (r: EntryRow): Entry => ({
  id: r.id, type: r.type, amount: r.amount, category: r.category, tag: r.tag, date: r.date, ym: r.ym,
  memo: r.memo, createdAt: r.created_at, updatedAt: r.updated_at, deleted: r.deleted === 1
});

const COLS = ['type', 'amount', 'category', 'tag', 'date', 'ym', 'memo', 'created_at', 'updated_at', 'deleted'] as const;

/**
 * 記録をまとめて書き込む文を作る。
 * mode='lww'：updated_at が新しいときだけ中身を更新（後勝ち）。負けた行も rev は進め、
 *             送った端末が次の取り込みでサーバー側の内容を受け取れるようにする。
 * mode='force'：無条件で上書き（復元用）。
 */
function upsertEntries(db: D1Database, rows: Entry[], mode: 'lww' | 'force'): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const newer = 'excluded.updated_at > entries.updated_at';
  const set = COLS.map(c => (mode === 'lww' ? `${c} = CASE WHEN ${newer} THEN excluded.${c} ELSE entries.${c} END` : `${c} = excluded.${c}`));
  for (let i = 0; i < rows.length; i += ROWS_PER_STMT) {
    const chunk = rows.slice(i, i + ROWS_PER_STMT);
    const sql =
      `INSERT INTO entries (id, ${COLS.join(', ')}, rev) VALUES ` +
      chunk.map(() => `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${REV})`).join(', ') +
      ` ON CONFLICT(id) DO UPDATE SET ${set.join(', ')}, rev = excluded.rev`;
    const values = chunk.flatMap(e => [
      e.id, e.type, e.amount, e.category, e.tag, e.date, e.ym, e.memo, e.createdAt, e.updatedAt, e.deleted ? 1 : 0
    ]);
    stmts.push(db.prepare(sql).bind(...values));
  }
  return stmts;
}

function upsertSettings(db: D1Database, s: StampedSettings, mode: 'lww' | 'force'): D1PreparedStatement {
  const newer = 'excluded.updated_at > settings.updated_at';
  const set = mode === 'lww'
    ? `value = CASE WHEN ${newer} THEN excluded.value ELSE settings.value END, updated_at = MAX(excluded.updated_at, settings.updated_at)`
    : 'value = excluded.value, updated_at = excluded.updated_at';
  return db
    .prepare(`INSERT INTO settings (key, value, updated_at, rev) VALUES ('main', ?, ?, ${REV}) ON CONFLICT(key) DO UPDATE SET ${set}, rev = excluded.rev`)
    .bind(JSON.stringify(s.value), s.updatedAt);
}

const readRev = (db: D1Database) => db.prepare("SELECT value FROM meta WHERE key = 'rev'");

/** 端末の変更を受け取って保存する */
export async function push(db: D1Database, entries: Entry[], settings: StampedSettings | undefined): Promise<PushResponse> {
  if (!entries.length && !settings) {
    const r = await readRev(db).first<{ value: number }>();
    return { rev: r?.value ?? 0 };
  }
  const stmts = [db.prepare(BUMP), ...upsertEntries(db, entries, 'lww')];
  if (settings) stmts.push(upsertSettings(db, settings, 'lww'));
  stmts.push(readRev(db));
  const res = await db.batch<{ value: number }>(stmts);
  return { rev: res[res.length - 1]?.results[0]?.value ?? 0 };
}

/** 前回以降に変わった記録・設定を返す */
export async function pull(db: D1Database, since: number, after: string | null): Promise<PullResponse> {
  const entriesStmt = after
    ? db.prepare('SELECT * FROM entries WHERE rev > ? OR (rev = ? AND id > ?) ORDER BY rev, id LIMIT ?').bind(since, since, after, PULL_LIMIT + 1)
    : db.prepare('SELECT * FROM entries WHERE rev > ? ORDER BY rev, id LIMIT ?').bind(since, PULL_LIMIT + 1);
  // 3つの読み取りを1トランザクションで行い、rev と中身の食い違いを防ぐ
  const [er, sr, mr] = await db.batch([
    entriesStmt,
    db.prepare("SELECT value, updated_at, rev FROM settings WHERE key = 'main' AND rev > ?").bind(after ? since - 1 : since),
    readRev(db)
  ]);
  const rows = (er?.results ?? []) as EntryRow[];
  const more = rows.length > PULL_LIMIT;
  if (more) rows.length = PULL_LIMIT;
  const srow = (sr?.results[0] ?? null) as SettingsRow | null;
  const last = rows[rows.length - 1];
  return {
    rev: more && last ? last.rev : ((mr?.results[0] as { value: number } | undefined)?.value ?? 0),
    after: more && last ? last.id : null,
    more,
    entries: rows.map(toEntry),
    settings: srow ? { value: JSON.parse(srow.value) as Settings, updatedAt: srow.updated_at } : null
  };
}

/** 既存の記録をすべて「削除済み」にする文（中身も消す）。他の端末にも削除が伝わる */
const tombstoneAll = (db: D1Database, now: number) =>
  db.prepare(`UPDATE entries SET deleted = 1, amount = 0, category = '', tag = '', memo = '', updated_at = ?, rev = ${REV} WHERE deleted = 0 OR amount != 0 OR memo != ''`).bind(now);

/**
 * 復元の開始：既存の記録をすべて削除済みにし、設定を置き換える。
 * 記録本体は replaceAppend で小分けに送る（無料プランの CPU 時間の上限に収めるため）。
 */
export async function replaceBegin(db: D1Database, settings: Settings, now: number): Promise<ReplaceResponse> {
  const res = await db.batch<{ value: number }>([
    db.prepare(BUMP),
    tombstoneAll(db, now),
    upsertSettings(db, { value: settings, updatedAt: now }, 'force'),
    readRev(db)
  ]);
  return { rev: res[res.length - 1]?.results[0]?.value ?? 0, updatedAt: now };
}

/** 復元の続き：記録を無条件で書き込む（updatedAt は replaceBegin が返した値にそろえる） */
export async function replaceAppend(db: D1Database, entries: Entry[], updatedAt: number): Promise<ReplaceResponse> {
  const rows = entries.filter(e => !e.deleted).map(e => ({ ...e, updatedAt }));
  const res = await db.batch<{ value: number }>([db.prepare(BUMP), ...upsertEntries(db, rows, 'force'), readRev(db)]);
  return { rev: res[res.length - 1]?.results[0]?.value ?? 0, updatedAt };
}

/** 全削除：記録を消し、設定を初期状態に戻す */
export async function wipeAll(db: D1Database, now: number): Promise<ReplaceResponse> {
  return replaceBegin(db, DEFAULT_SETTINGS, now);
}
