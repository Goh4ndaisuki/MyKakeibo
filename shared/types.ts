/**
 * 画面（src/）とサーバー（worker/）で共有する型定義。
 * ここを変えると、両方の影響箇所を TypeScript が指摘します。
 */

export type EntryType = 'expense' | 'income';

/** 1件の記録 */
export interface Entry {
  id: string;
  type: EntryType;
  amount: number;
  category: string;
  /** タグ（未設定は空文字） */
  tag: string;
  /** YYYY-MM-DD */
  date: string;
  /** YYYY-MM（月別検索用） */
  ym: string;
  memo: string;
  createdAt: number;
  /** 最終変更日時（ミリ秒）。同期で「後勝ち」の判定に使う */
  updatedAt: number;
  /** 削除済み（論理削除）。削除を他の端末へ伝えるために行は残す */
  deleted: boolean;
}

/** 入力フォームから渡す値 */
export type EntryInput = Pick<Entry, 'type' | 'amount' | 'category' | 'tag' | 'date' | 'memo'>;

/** カテゴリ・タグ・予算 */
export interface Settings {
  categories: Record<EntryType, string[]>;
  /** キーは「種別:カテゴリ名」 */
  tags: Record<string, string[]>;
  budget: number;
}

/** 変更日時付きの設定（同期用） */
export interface StampedSettings {
  value: Settings;
  updatedAt: number;
}

/** バックアップファイルの形式 */
export interface Backup extends Settings {
  app: 'kakeibo';
  version: number;
  entries: Entry[];
}

// ---------- 同期 API ----------

/** POST /api/sync の送信内容 */
export interface PushBody {
  entries: Entry[];
  settings?: StampedSettings;
}
/** POST /api/sync の応答 */
export interface PushResponse {
  rev: number;
}
/**
 * GET /api/sync?since=<rev>&after=<id> の応答。
 * 件数が多いときは分割して返す（more=true のときは rev と after を付けて続きを取得）
 */
export interface PullResponse {
  /** 次回の since に使う変更番号 */
  rev: number;
  /** 続きを取得するときの位置（同じ変更番号の中の最後の id） */
  after: string | null;
  more: boolean;
  entries: Entry[];
  settings: StampedSettings | null;
}
/** POST /api/replace/begin, /api/replace/append, DELETE /api/all の応答 */
export interface ReplaceResponse {
  rev: number;
  /** サーバーが付けた変更日時。端末側もこの値にそろえる */
  updatedAt: number;
}
export interface ApiError {
  error: string;
}

// ---------- 画面用 ----------

export type ViewId = 'home' | 'list' | 'stats' | 'settings';

/** 集計画面のページ（内訳／先月比較／推移／収支） */
export type StatsPage = 'breakdown' | 'compare' | 'trend' | 'balance';

/** 集計画面の絞り込み。tag: null=すべて、''=タグなし */
export interface StatsFilter {
  type: EntryType;
  cat: string | null;
  tag: string | null;
}

/** 同期の状態 */
export type SyncState =
  | { kind: 'synced'; at: number | null }
  | { kind: 'syncing' }
  | { kind: 'pending'; count: number }
  | { kind: 'offline'; count: number }
  | { kind: 'login'; count: number }
  | { kind: 'error'; count: number; message: string };
