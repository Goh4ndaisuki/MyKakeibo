import { useMemo } from 'react';
import { Delta } from '../components/Delta';
import { EntryItem } from '../components/EntryItem';
import { useMonth, useStore } from '../store';
import type { Entry, ViewId } from '../../shared/types';
import { currentYm, daysInMonth, monthNum, prevRange, signed, totals, upToDay, yen } from '../utils';

interface Props {
  ym: string;
  onOpen: (e: Entry) => void;
  go: (v: ViewId) => void;
}

export function Home({ ym, onOpen, go }: Props) {
  const { settings } = useStore();
  const month = useMonth(ym);
  const t = useMemo(() => totals(month), [month]);
  const prev = prevRange(ym);
  const prevAll = useMonth(prev.ym);
  const p = useMemo(() => totals(upToDay(prevAll, prev.untilDay)), [prevAll, prev.untilDay]);
  const budget = settings.budget;

  let budgetCard;
  if (budget > 0) {
    const pct = t.exp / budget, left = budget - t.exp;
    const isCur = ym === currentYm();
    const daysLeft = isCur ? daysInMonth(ym) - new Date().getDate() + 1 : 0;
    const [cls, txt] = pct > 1 ? ['over', '⚠ 予算オーバー'] : pct > 0.8 ? ['warn', '! 残りわずか'] : ['ok', '✓ 予算内'];
    budgetCard = (
      <>
        <h2>予算 <span className={`badge ${cls}`}>{txt}</span></h2>
        <div className="budget-top"><span className="left num">{left >= 0 ? `残り ${yen(left)}` : `${yen(-left)} 超過`}</span></div>
        <div className="budget-bar">
          <div style={{ width: `${Math.min(pct, 1) * 100}%`, ...(pct > 1 ? { background: 'var(--critical)' } : pct > 0.8 ? { background: '#f2a600' } : {}) }} />
        </div>
        <div className="budget-meta num">
          <span>{yen(t.exp)} / {yen(budget)}（{Math.round(pct * 100)}%）</span>
          <span>{isCur && left > 0 && daysLeft > 0 ? `1日 ${yen(left / daysLeft)}まで` : ''}</span>
        </div>
      </>
    );
  } else {
    budgetCard = (
      <div className="budget-empty">
        <span>月の予算を決めると、残りの金額がわかります</span>
        <button onClick={() => go('settings')}>設定する</button>
      </div>
    );
  }

  const recent = month.slice(0, 5);
  return (
    <section className="view active">
      <div className="hero">
        <div className="lbl">{monthNum(ym)}月の収支</div>
        <div className="big num">{signed(t.bal)}</div>
        <div className="split">
          <div><small>収入</small><b className="num">{yen(t.inc)}</b></div>
          <div><small>支出</small><b className="num">{yen(t.exp)}</b></div>
        </div>
        {(p.inc > 0 || p.exp > 0) && (
          <div className="cmpline">
            <span>{prev.untilDay !== null ? '先月同日比' : '先月比'}</span>
            <span>支出 <Delta cur={t.exp} prev={p.exp} upIsGood={false} plain /></span>
            <span>収支 <Delta cur={t.bal} prev={p.bal} upIsGood plain showPct={false} /></span>
          </div>
        )}
      </div>
      <div className="card">{budgetCard}</div>
      <div className="card">
        <h2>最近の記録 <a onClick={() => go('list')}>すべて見る</a></h2>
        {recent.length
          ? recent.map(e => <EntryItem key={e.id} entry={e} showDate onOpen={onOpen} />)
          : <div className="empty"><span className="e">📝</span>まだ記録がありません<br />下の ＋ ボタンから記録しましょう</div>}
      </div>
    </section>
  );
}
