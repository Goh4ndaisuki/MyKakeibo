import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { useStore } from '../store';
import { useToast } from '../toast';
import type { Entry, EntryType } from '../../shared/types';
import { emo, tkey, TYPE_JA, vibrate, yen } from '../utils';

interface Props {
  open: boolean;
  /** 編集する記録（新規なら null） */
  entry: Entry | null;
  defaultDate: string;
  onClose: () => void;
  /** 保存後に、記録した日付の月へ移動するため */
  onSaved: (date: string) => void;
}

const KEYS = ['7', '8', '9', 'bs', '4', '5', '6', '1', '2', '3', '0', '00', 'c'] as const;

export function EntrySheet({ open, entry, defaultDate, onClose, onSaved }: Props) {
  const { settings, setSettings, addEntry, updateEntry, deleteEntry } = useStore();
  const toast = useToast();
  const [type, setType] = useState<EntryType>('expense');
  const [cat, setCat] = useState('');
  const [tag, setTag] = useState('');
  const [amt, setAmt] = useState('');
  const [date, setDate] = useState('');
  const [memo, setMemo] = useState('');
  const sheetRef = useRef<HTMLDivElement>(null);

  // 開くたびにフォームを初期化
  useEffect(() => {
    if (!open) return;
    setType(entry?.type ?? 'expense');
    setCat(entry?.category ?? '');
    setTag(entry?.tag ?? '');
    setAmt(entry ? String(entry.amount) : '');
    setDate(entry?.date ?? defaultDate);
    setMemo(entry?.memo ?? '');
  }, [open, entry, defaultDate]);

  // 開いている間は背面のスクロールを止める
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const cats = settings.categories[type];
  // 削除済みカテゴリの記録を編集する場合はそのカテゴリも表示
  const keepOld = entry && entry.type === type && entry.category === cat && !cats.includes(cat);
  const curCat = cats.includes(cat) || keepOld ? cat : cats[0] ?? '';
  const catList = keepOld ? [...cats, cat] : cats;
  const tagList = settings.tags[tkey(type, curCat)] ?? [];
  const tags = tag && !tagList.includes(tag) ? [...tagList, tag] : tagList;
  const inc = type === 'income';

  const pickCat = (c: string) => { if (c !== curCat) setTag(''); setCat(c); vibrate(); };

  const addTag = async () => {
    const n = (prompt(`「${curCat}」に追加するタグ名`) ?? '').trim();
    if (!n) return;
    if (!tagList.includes(n)) {
      await setSettings({ ...settings, tags: { ...settings.tags, [tkey(type, curCat)]: [...tagList, n] } });
    }
    setTag(n);
  };

  const press = (k: (typeof KEYS)[number]) => {
    vibrate();
    if (k === 'bs') setAmt(a => a.slice(0, -1));
    else if (k === 'c') setAmt('');
    else setAmt(a => (a.length >= 9 ? a : (a + k).replace(/^0+/, '').slice(0, 9)));
  };

  const submit = async () => {
    const amount = Number(amt);
    if (!amount) { toast('金額を入力してください'); return; }
    if (!date) { toast('日付を入力してください'); return; }
    const input = { type, amount, category: curCat, tag, date, memo: memo.trim() };
    try {
      if (entry) { await updateEntry(entry.id, input); toast('更新しました'); }
      else { await addEntry(input); toast(`${TYPE_JA[type]} ${yen(amount)} を記録しました`); }
      onSaved(date);
      onClose();
    } catch {
      toast('保存に失敗しました');
    }
  };

  const remove = async () => {
    if (!entry || !confirm('この記録を削除しますか？')) return;
    await deleteEntry(entry.id);
    toast('削除しました');
    onClose();
  };

  // 下にスワイプして閉じる
  const drag = useRef<{ y0: number; dy: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const s = sheetRef.current;
    if (!s || s.scrollTop > 0 || (e.target as HTMLElement).closest('.cat-grid, .tagrow')) return;
    drag.current = { y0: e.touches[0]?.clientY ?? 0, dy: 0 };
    s.style.transition = 'none';
  };
  const onTouchMove = (e: TouchEvent) => {
    const d = drag.current, s = sheetRef.current;
    if (!d || !s) return;
    d.dy = Math.max(0, (e.touches[0]?.clientY ?? 0) - d.y0);
    s.style.transform = `translateY(${d.dy}px)`;
  };
  const onTouchEnd = () => {
    const d = drag.current, s = sheetRef.current;
    if (!d || !s) return;
    s.style.transition = '';
    s.style.transform = '';
    if (d.dy > 90) onClose();
    drag.current = null;
  };

  return (
    <>
      <div className={`sheet-bg${open ? ' show' : ''}`} onClick={onClose} />
      <div
        ref={sheetRef} className={`sheet${open ? ' show' : ''}`} role="dialog" aria-modal="true" aria-hidden={!open}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
      >
        <div className="grab" />
        <div className="sheet-head">
          <div className="seg">
            {(['expense', 'income'] as const).map(t => (
              <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{TYPE_JA[t]}</button>
            ))}
          </div>
          <button className="x" onClick={onClose} aria-label="閉じる">✕</button>
        </div>

        <div className={`amount-disp${inc ? ' in' : ''}`}>
          <span>¥</span>
          <b className={`num${amt ? '' : ' zero'}`}>{amt ? Number(amt).toLocaleString('ja-JP') : '0'}</b>
        </div>

        <div className={`cat-grid${inc ? ' in' : ''}`}>
          {catList.map(c => (
            <button key={c} className={c === curCat ? 'on' : ''} onClick={() => pickCat(c)}>
              <span className="e">{emo(c)}</span>{c}
            </button>
          ))}
        </div>

        <div className={`tagrow ${inc ? 'in' : 'exp'}`}>
          <button className={`tag${tag ? '' : ' on'}`} onClick={() => { setTag(''); vibrate(); }}>タグなし</button>
          {tags.map(t => (
            <button key={t} className={`tag${t === tag ? ' on' : ''}`} onClick={() => { setTag(t); vibrate(); }}>{t}</button>
          ))}
          <button className="tag add" onClick={addTag}>＋ タグ</button>
        </div>

        <div className="meta-row">
          <input type="date" className="field" value={date} onChange={e => setDate(e.target.value)} />
          <input type="text" className="field" value={memo} onChange={e => setMemo(e.target.value)} placeholder="メモ（任意）" maxLength={100} enterKeyHint="done" />
        </div>

        <div className={`keypad${inc ? ' in' : ''}`}>
          {KEYS.map(k => (
            <button key={k} className={k === 'bs' ? 'bs' : k === 'c' ? 'clr' : undefined} onClick={() => press(k)}
              aria-label={k === 'bs' ? '1文字消す' : k === 'c' ? 'クリア' : undefined}>
              {k === 'bs' ? '⌫' : k === 'c' ? 'C' : k}
            </button>
          ))}
          <button className="ok" onClick={submit}>{entry ? '更新' : '記録'}</button>
        </div>
        {entry && <button className="del-link" onClick={remove}>この記録を削除</button>}
      </div>
    </>
  );
}
