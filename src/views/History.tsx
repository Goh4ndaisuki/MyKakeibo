import { useDeferredValue, useMemo, useState } from 'react';
import { EntryItem } from '../components/EntryItem';
import { useMonth } from '../store';
import type { Entry } from '../../shared/types';
import { dayLabel, totals, yen } from '../utils';

interface Props {
  ym: string;
  onOpen: (e: Entry) => void;
}

export function History({ ym, onOpen }: Props) {
  const month = useMonth(ym);
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q.trim().toLowerCase()); // 入力中も画面が固まらないように

  const days = useMemo(() => {
    const list = dq ? month.filter(e => `${e.memo} ${e.category} ${e.tag}`.toLowerCase().includes(dq)) : month;
    const map = new Map<string, Entry[]>();
    for (const e of list) {
      const arr = map.get(e.date);
      if (arr) arr.push(e); else map.set(e.date, [e]);
    }
    return [...map.entries()];
  }, [month, dq]);

  return (
    <section className="view active">
      <input type="search" className="search" value={q} onChange={e => setQ(e.target.value)} placeholder="メモ・カテゴリ・タグで検索" />
      {days.length === 0 && (
        <div className="card empty"><span className="e">🔍</span>{dq ? '該当する記録がありません' : 'この月の記録はまだありません'}</div>
      )}
      {days.map(([d, items]) => {
        const t = totals(items);
        return (
          <div key={d} className="day card">
            <div className="day-head">
              <span>{dayLabel(d, false)}</span>
              <span className="num">
                {t.exp ? `−${yen(t.exp)}` : ''}{t.exp && t.inc ? '　' : ''}{t.inc ? `+${yen(t.inc)}` : ''}
              </span>
            </div>
            {items.map(e => <EntryItem key={e.id} entry={e} showDate={false} onOpen={onOpen} />)}
          </div>
        );
      })}
    </section>
  );
}
