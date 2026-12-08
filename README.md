# 家計簿 PWA（React + TypeScript ／ Cloudflare 版）

スマホのホーム画面から使える個人用の家計簿です。記録はまず端末に保存され、通信できるときに Cloudflare のデータベース（D1）へ自動で同期されます。アプリ全体は Cloudflare Access のログインで保護します。

公開してスマホで使うまでの手順は、別紙「スマホで使う方法.md」を見てください。

## 構成

```
 スマホ（React の画面 ＋ 端末内 IndexedDB ＋ 送信待ち）
        │ HTTPS
 Cloudflare Access（本人だけ通す）
        │
 Worker（kakeibo） ─ 画面ファイルの配信（dist/）
                   └ /api/*（同期 API） ── D1（データの正本）
```

| 項目 | 内容 |
|---|---|
| 画面 | React 19 + TypeScript（strict）＋ Vite |
| PWA | vite-plugin-pwa（オフライン起動・自動更新） |
| サーバー | Cloudflare Workers（静的アセット配信＋API） |
| データベース | Cloudflare D1（正本）＋ IndexedDB（端末内の控え・送信待ち） |
| ログイン | Cloudflare Access ＋ Worker 側でのトークン検証 |

## フォルダ構成

```
shared/        画面とサーバーで共有する型・初期設定
worker/        サーバー側（Cloudflare Worker）
  index.ts       入口。/api/* を処理し、それ以外は画面ファイルを返す
  auth.ts        Cloudflare Access のトークン（JWT）検証
  sync.ts        同期 API（D1 の読み書き）
  validate.ts    受け取ったデータの検証
migrations/    D1 のテーブル定義
src/           画面側
  db.ts          端末内 DB（entries / settings / outbox / meta）
  sync.ts        同期処理（送信・取り込み・状態管理）
  store.tsx      アプリ全体の状態
  components/    入力シート・グラフ・同期状態の表示など
  views/         ホーム／履歴／集計／設定
wrangler.example.jsonc  Worker・D1 の設定のひな形（コピーして wrangler.jsonc を作る）
```

## コマンド

| コマンド | 内容 |
|---|---|
| `npm install` | 必要なパッケージを入れる（初回のみ） |
| `npm run typecheck` | 画面とサーバーの型チェック |
| `npm run build` | 型チェック → `dist/` に画面ファイルを出力 |
| `npm run build:cf` | `wrangler.jsonc` を用意してからビルド（Cloudflare の自動ビルドで使う） |
| `npm run deploy` | ビルドして Cloudflare に公開（パソコンから公開する場合） |
| `npm run db:migrate` | D1（本番）にテーブルを作る・更新する |
| `npm run db:migrate:local` | パソコン内の D1 にテーブルを作る |
| `npm run preview` | ビルドして、パソコン上で本番と同じ構成を動かす（http://localhost:8787） |
| `npm run dev:api` ＋ `npm run dev` | 画面を編集しながら確認（http://localhost:5173、API は 8787 へ転送） |

## 無料プランで動かすための工夫

Cloudflare の無料プランだけで動くように作っています。有料プランは使いません。

- 無料プランの Worker は 1 リクエストあたりの CPU 時間が約 10ms まで。端末からの送信は 300 件ずつ、取り込みは 1,000 件ずつに分け、サーバーは 1 回 1,000 件を超える送信を受け付けない（目安の計測：300 件の送信で約 1〜2ms）
- 復元も「開始」と「300 件ずつの書き込み」に分けて送る
- 認証の公開鍵は取り込み済みのものを再利用し、リクエストごとの処理を減らす
- D1 の無料枠を超えた場合も、その日は同期が止まるだけで端末内での記録は続けられる（請求は発生しない）

## 公開（Cloudflare Workers Builds）

GitHub の `main` に上げると Cloudflare が自動でビルド・公開します（設定は「docs/スマホで使う方法.md」3 章）。

| 項目 | 値 |
|---|---|
| Worker 名 | `kakeibo` |
| ビルドコマンド | `npm run build:cf` |
| デプロイコマンド | `npx wrangler deploy` |
| ビルド変数 | `D1_DATABASE_ID`（D1 の ID） |
| Worker のシークレット | `TEAM_DOMAIN`、`POLICY_AUD` |

`npm run build:cf` は、`wrangler.jsonc` がなければ `wrangler.example.jsonc` とビルド変数 `D1_DATABASE_ID` から作ってからビルドします（`scripts/prepare-wrangler.mjs`）。

## 設定値の扱い（公開リポジトリのため）

自分の環境の値は、リポジトリに載せない形にしています。

| 値 | 置き場所 |
|---|---|
| D1 の `database_id` | 自動公開：ビルド変数 `D1_DATABASE_ID`／パソコン：`wrangler.jsonc`（`.gitignore` 済み） |
| Access の `TEAM_DOMAIN`・`POLICY_AUD` | Worker のシークレット（管理画面の「変数とシークレット」か `npx wrangler secret put`。どのファイルにも書かない） |
| ローカル開発用の設定 | `.dev.vars`（`.dev.vars.example` をコピー。`.gitignore` 済み） |

## パソコンで動かす（任意）

1. `wrangler.example.jsonc` を `wrangler.jsonc` に、`.dev.vars.example` を `.dev.vars` にコピーする（`.dev.vars` は localhost のときだけログイン確認を省略する設定）
2. `npm run db:migrate:local`
3. `npm run preview` を実行し、http://localhost:8787 を開く

## 同期のしくみ

1. 画面での変更は、端末内 DB への保存と「送信待ち（outbox）」への追加を同時に行う。保存はすぐ終わり、通信は待たない。
2. 少し待って（連続入力をまとめて）`POST /api/sync` で 300 件ずつ送る。サーバーは記録ごとに変更日時を比べ、新しい方を残す（後勝ち）。
3. `GET /api/sync?since=<変更番号>` で前回以降の変更だけを受け取る。件数が多いときは 1,000 件ずつに分けて取得する。
4. 削除は「削除済み」の印として送るので、ほかの端末からも消える。削除された記録の中身（金額・メモ等）はサーバーに残さない。

同期は、起動時・記録の直後・通信が戻ったとき・アプリに戻ったとき・同期状態の表示をタップしたときに行われます。

## API

すべて Cloudflare Access の保護下にあり、Worker でもトークンを検証します。

| メソッド・パス | 内容 |
|---|---|
| `GET /api/sync?since=&after=` | 差分の取り込み |
| `POST /api/sync` | 変更の送信 |
| `POST /api/replace/begin` | 復元の開始（既存の記録を削除済みにし、設定を置き換え） |
| `POST /api/replace/append` | 復元の続き（記録を 300 件ずつ書き込み） |
| `DELETE /api/all` | 全削除 |
| `GET /api/me` | ログイン中のメールアドレス |
| `GET /api/login` | ログインし直し（ログイン後にトップへ戻す） |

## 動作確認の状況

この版の作成環境ではパッケージのインストールができなかったため、次の方法で確認しています。

- **サーバー側**：D1 と同じ SQLite を Node.js で動かす代替環境で、21 項目のテストを実施（認証の拒否パターン、入力検証、後勝ち、削除の同期、1,000 件超の送信の拒否、4,500 件の分割送信と分割取り込み、復元、全削除など）。すべて成功。
- **本物の D1**：テーブル作成と、同期で使う SQL（後勝ちの書き込み・差分の取り込み）を実際の D1 で実行し、想定どおり動くことを確認（確認用データは削除済み）。
- **通し確認**：Cloudflare（Access → Worker → D1）の動きを再現したテスト用サーバーと、2 台の端末に見立てたブラウザで 12 項目を確認（オフライン記録→自動送信、端末間の反映、削除の同期、同時編集の後勝ち、ログイン切れからの復帰、全削除、現行版バックアップ 700 件の分割復元）。すべて成功、画面のエラーなし。
- **型チェック**：サーバー側は strict で通過。画面側は React の型定義の代わりに簡易定義を使ってロジック部分を確認。

**未確認**（公開時に確認すること）：`npm install`、`npm run build`（vite build と Service Worker の生成）、Workers Builds での公開と Access を通した動作、iPhone・Android の実機確認。特に、Access のログインとホーム画面に追加したアプリの組み合わせは実機で最初に確かめてください。
