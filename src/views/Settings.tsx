import { useEffect, useRef, useState } from 'react';
import type { Backup, EntryType, Settings as SettingsT } from '../../shared/types';
import { syncLabel } from '../components/SyncBadge';
import { normalizeBackup, useStore } from '../store';
import { fetchMe, LoginRequired, Offline, relogin } from '../sync';
import type { ThemePref } from '../theme';
import { useToast } from '../toast';
import { downloadFile, emo, tkey, todayStr, TYPE_JA, yen } from '../utils';

/** サーバーが必要な操作の失敗理由を、分かる言葉にする */
function explain(e: unknown): string {
  if (e instanceof Offline) return 'オフラインのため実行できません。通信できる場所でやり直してください';
  if (e instanceof LoginRequired) return 'ログインが切れています。「ログインし直す」を押してください';
  return e instanceof Error ? e.message : '失敗しました';
}

const THEMES: { id: ThemePref; label: string }[] = [
  { id: 'system', label: '端末に合わせる' },
  { id: 'light', label: 'ライト' },
  { id: 'dark', label: 'ダーク' }
];

export function Settings({ theme, setTheme }: { theme: ThemePref; setTheme: (t: ThemePref) => void }) {
  const store = useStore();
  const { settings, setSettings, entries } = store;
  const toast = useToast();
  const [budget, setBudget] = useState(settings.budget ? String(settings.budget) : '');
  const [catType, setCatType] = useState<EntryType>('expense');
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [newCat, setNewCat] = useState('');
  const [newTag, setNewTag] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sync = store.sync;
  const sl = syncLabel(sync);

  useEffect(() => { fetchMe().then(r => setEmail(r.email)).catch(() => undefined); }, [sync.kind]);

  const list = settings.categories[catType];
  const withCats = (next: string[]): SettingsT => ({ ...settings, categories: { ...settings.categories, [catType]: next } });
  const tagsOf = (c: string) => settings.tags[tkey(catType, c)] ?? [];
  const withTags = (c: string, next: string[]): SettingsT => ({ ...settings, tags: { ...settings.tags, [tkey(catType, c)]: next } });
  const countUsed = (pred: (e: (typeof entries)[number]) => boolean) => entries.filter(pred).length;

  const saveBudget = async () => {
    const v = Math.max(0, Math.round(Number(budget) || 0));
    await setSettings({ ...settings, budget: v });
    (document.activeElement as HTMLElement | null)?.blur();
    toast(v ? `予算を ${yen(v)} に設定しました` : '予算を無効にしました');
  };

  const moveUp = (i: number) => {
    if (i <= 0) return;
    const next = [...list];
    [next[i - 1], next[i]] = [next[i] as string, next[i - 1] as string];
    void setSettings(withCats(next));
  };
  const renameCat = async (name: string) => {
    const nn = (prompt('新しい名前', name) ?? '').trim();
    if (!nn || nn === name) return;
    if (list.includes(nn)) { toast('同じ名前のカテゴリがあります'); return; }
    await store.renameCategory(catType, name, nn);
    if (openCat === name) setOpenCat(nn);
  };
  const deleteCat = async (name: string) => {
    if (list.length <= 1) { toast('カテゴリは1つ以上必要です'); return; }
    const used = countUsed(e => e.type === catType && e.category === name);
    if (!confirm(used ? `「${name}」を削除しますか？\n既存の記録 ${used} 件はそのまま残ります。` : `「${name}」を削除しますか？`)) return;
    const next = withCats(list.filter(c => c !== name));
    const { [tkey(catType, name)]: _removed, ...tags } = next.tags;
    await setSettings({ ...next, tags });
  };
  const addCat = async () => {
    const n = newCat.trim();
    if (!n) return;
    if (list.includes(n)) { toast('すでにあります'); return; }
    await setSettings(withCats([...list, n]));
    setNewCat('');
    toast('追加しました');
  };

  const addTag = async (c: string) => {
    const n = newTag.trim();
    if (!n) return;
    if (tagsOf(c).includes(n)) { toast('すでにあります'); return; }
    await setSettings(withTags(c, [...tagsOf(c), n]));
    setNewTag('');
  };
  const deleteTag = async (c: string, t: string) => {
    const used = countUsed(e => e.type === catType && e.category === c && e.tag === t);
    if (!confirm(used ? `タグ「${t}」を削除しますか？\n記録 ${used} 件のタグはそのまま残ります。` : `タグ「${t}」を削除しますか？`)) return;
    await setSettings(withTags(c, tagsOf(c).filter(x => x !== t)));
  };
  const renameTag = async (c: string, t: string) => {
    const nn = (prompt('タグの新しい名前', t) ?? '').trim();
    if (!nn || nn === t) return;
    if (tagsOf(c).includes(nn)) { toast('同じ名前のタグがあります'); return; }
    await store.renameTag(catType, c, t, nn);
  };

  const exportCsv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: (string | number)[][] = [['日付', '種別', 'カテゴリ', 'タグ', '金額', 'メモ']];
    for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([e.date, TYPE_JA[e.type], e.category, e.tag, e.amount, e.memo]);
    }
    downloadFile(`kakeibo_${todayStr()}.csv`, '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  };
  const exportJson = () => {
    const b: Backup = { app: 'kakeibo', version: 3, ...settings, entries };
    downloadFile(`kakeibo_backup_${todayStr()}.json`, JSON.stringify(b), 'application/json');
  };
  const importJson = async (f: File) => {
    let n: ReturnType<typeof normalizeBackup>;
    try {
      const d = JSON.parse(await f.text()) as Partial<Backup>;
      if (!Array.isArray(d.entries) || !d.categories) throw new Error('invalid');
      n = normalizeBackup(d);
    } catch {
      toast('ファイルを読み込めませんでした');
      return;
    }
    if (!confirm(`${n.entries.length} 件の記録を読み込みます。\n現在のデータは、この端末とサーバーの両方で置き換えられます。よろしいですか？`)) return;
    setBusy(true);
    try {
      await store.replaceAll(n.entries, n.settings);
      setBudget(n.settings.budget ? String(n.settings.budget) : '');
      toast('復元しました');
    } catch (e) {
      toast(explain(e));
    } finally {
      setBusy(false);
    }
  };
  const wipe = async () => {
    if (!confirm('すべての記録と設定を削除します。\nこの端末だけでなく、サーバー上のデータ（ほかの端末で見えるデータ）も削除されます。\n本当に削除しますか？')) return;
    setBusy(true);
    try {
      await store.wipe();
      setBudget('');
      toast('削除しました');
    } catch (e) {
      toast(explain(e));
    } finally {
      setBusy(false);
    }
  };
  const lastSync = sync.kind === 'synced' && sync.at ? new Date(sync.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <section className="view active">
      <div className="card">
        <h2>画面の表示</h2>
        <div className="seg seg3" role="group" aria-label="画面の明るさ">
          {THEMES.map(t => (
            <button key={t.id} className={theme === t.id ? 'on' : ''} onClick={() => setTheme(t.id)}>{t.label}</button>
          ))}
        </div>
        <p className="note">「端末に合わせる」は、スマホのダークモード設定に自動で合わせます。この設定は端末ごとに保存されます</p>
      </div>

      <div className="card">
        <h2>月の予算（支出）</h2>
        <input type="number" className="field num" inputMode="numeric" placeholder="例: 150000（空欄で無効）" value={budget} onChange={e => setBudget(e.target.value)} />
        <button className="btn" onClick={saveBudget}>予算を保存</button>
      </div>

      <div className="card">
        <h2>カテゴリ</h2>
        <div className="seg">
          {(['expense', 'income'] as const).map(t => (
            <button key={t} className={catType === t ? 'on' : ''} onClick={() => { setCatType(t); setOpenCat(null); }}>{TYPE_JA[t]}</button>
          ))}
        </div>
        {list.map((c, i) => (
          <div key={c}>
            <div className="cat-edit">
              <span className="e">{emo(c)}</span><span className="n">{c}</span>
              <button className="tg" onClick={() => { setOpenCat(openCat === c ? null : c); setNewTag(''); }}>タグ {tagsOf(c).length}</button>
              <button disabled={i === 0} onClick={() => moveUp(i)} aria-label="上へ">▲</button>
              <button onClick={() => renameCat(c)}>変更</button>
              <button className="del" onClick={() => deleteCat(c)}>削除</button>
            </div>
            {openCat === c && (
              <div className="tag-ed">
                {tagsOf(c).length === 0 && <span className="note" style={{ margin: 0 }}>タグはまだありません</span>}
                {tagsOf(c).map(t => (
                  <button key={t} className="tag" onClick={() => renameTag(c, t)}>
                    {t}<span className="x" aria-label="削除" onClick={e => { e.stopPropagation(); void deleteTag(c, t); }}>×</span>
                  </button>
                ))}
                <div className="addrow">
                  <input type="text" className="field" placeholder={`${c}に追加するタグ`} maxLength={12} value={newTag}
                    onChange={e => setNewTag(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addTag(c); }} />
                  <button onClick={() => addTag(c)}>追加</button>
                </div>
              </div>
            )}
          </div>
        ))}
        <div className="addrow">
          <input type="text" className="field" placeholder="新しいカテゴリ名" maxLength={10} value={newCat}
            onChange={e => setNewCat(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addCat(); }} />
          <button onClick={addCat}>追加</button>
        </div>
      </div>

      <div className="card">
        <h2>同期</h2>
        <div className="sync-row">
          <span className={`sync-badge big ${sl.tone}`} role="status"><span aria-hidden>{sl.icon}</span><span className="t">{sl.text}</span></span>
          {lastSync && <span className="note" style={{ margin: 0 }}>最終同期 {lastSync}</span>}
        </div>
        {sync.kind === 'error' && <p className="note" style={{ color: 'var(--critical)' }}>{sync.message}</p>}
        {email && <p className="note">ログイン中：{email}</p>}
        {sync.kind === 'login'
          ? <button className="btn" onClick={relogin}>ログインし直す</button>
          : <button className="btn sub" disabled={sync.kind === 'syncing'} onClick={() => void store.syncNow()}>今すぐ同期</button>}
        <p className="note">記録はまずこの端末に保存され、通信できるときにサーバー（Cloudflare）へ自動で送られます。ほかの端末の変更も自動で取り込みます。</p>
      </div>

      <div className="card">
        <h2>データ</h2>
        <div className="row2">
          <button className="btn sub" onClick={exportCsv}>CSV書き出し</button>
          <button className="btn sub" onClick={exportJson}>バックアップ</button>
        </div>
        <button className="btn sub" disabled={busy} onClick={() => fileRef.current?.click()}>バックアップから復元</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importJson(f); }} />
        <p className="note">復元と全削除は、サーバーのデータも置き換えるため通信が必要です。念のため、ときどきバックアップを保存しておくと安心です。</p>
        <button className="btn danger" disabled={busy} onClick={wipe}>すべてのデータを削除</button>
      </div>
    </section>
  );
}
