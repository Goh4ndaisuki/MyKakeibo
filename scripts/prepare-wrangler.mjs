/**
 * wrangler.jsonc を用意する。
 *
 * 公開リポジトリに D1 の ID を載せないため、wrangler.jsonc は Git に含めていない。
 *  - パソコンで: wrangler.jsonc が既にあれば何もしない（自分で作ったものをそのまま使う）
 *  - Cloudflare の自動ビルド（Workers Builds）で: ビルド変数 D1_DATABASE_ID から作る
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = 'wrangler.jsonc';
if (existsSync(target)) {
  console.log(`${target} があるので、そのまま使います`);
  process.exit(0);
}
const id = (process.env.D1_DATABASE_ID ?? '').trim();
if (!/^[0-9a-f-]{36}$/i.test(id)) {
  console.error(
    `${target} がありません。次のどちらかを行ってください:\n` +
    `  ・wrangler.example.jsonc をコピーして ${target} を作り、database_id を書く\n` +
    `  ・環境変数 D1_DATABASE_ID に D1 の ID を設定する（Cloudflare の自動ビルドではビルド変数に設定）`
  );
  process.exit(1);
}
const src = readFileSync('wrangler.example.jsonc', 'utf8');
const placeholder = 'ここに d1 create で表示された ID を貼る';
if (!src.includes(placeholder)) {
  console.error('wrangler.example.jsonc の database_id の書式が想定と違います');
  process.exit(1);
}
writeFileSync(target, src.replace(placeholder, id));
console.log(`${target} を D1_DATABASE_ID から作成しました`);
