-- 家計簿 D1 スキーマ（初版）
-- 適用: npx wrangler d1 migrations apply kakeibo --remote

-- 記録。削除も他の端末へ伝えるため、行は消さずに deleted=1 にする（論理削除）
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT    PRIMARY KEY,
  type       TEXT    NOT NULL CHECK (type IN ('expense', 'income')),
  amount     INTEGER NOT NULL CHECK (amount >= 0),
  category   TEXT    NOT NULL,
  tag        TEXT    NOT NULL DEFAULT '',
  date       TEXT    NOT NULL,
  ym         TEXT    NOT NULL,
  memo       TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  rev        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_rev ON entries (rev, id);
CREATE INDEX IF NOT EXISTS idx_entries_ym  ON entries (ym);

-- カテゴリ・タグ・予算（key='main' の1行に JSON で保存）
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  rev        INTEGER NOT NULL
);

-- 変更番号（変更のたびに 1 増える）
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT    PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT OR IGNORE INTO meta (key, value) VALUES ('rev', 0);
