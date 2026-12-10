import { change } from '../utils';

interface Props {
  cur: number;
  prev: number;
  /** 増えると良い値か（収入・収支は true、支出は false）。色の付け方だけが変わる */
  upIsGood: boolean;
  /** 割合（%）も表示するか */
  showPct?: boolean;
  /** 色を付けない（背景が濃い場所用） */
  plain?: boolean;
}

/**
 * 前月との差を「▲ ＋¥1,200（+12%）」の形で表示する。
 * 増減は色だけでなく ▲▼ の記号と ＋／− の符号でも示す。
 */
export function Delta({ cur, prev, upIsGood, showPct = true, plain = false }: Props) {
  const c = change(cur, prev);
  if (c.dir === 'flat') return <span className="delta flat">± ¥0</span>;
  const good = (c.dir === 'up') === upIsGood;
  const arrow = c.dir === 'up' ? '▲' : '▼';
  const sign = c.dir === 'up' ? '＋' : '−';
  const amount = Math.abs(Math.round(c.diff)).toLocaleString('ja-JP');
  const pct = showPct ? (c.pct === null ? '（先月 0）' : `（${c.pct > 0 ? '+' : ''}${c.pct}%）`) : '';
  return (
    <span className={`delta num ${plain ? '' : good ? 'good' : 'bad'}`}>
      {arrow} {sign}¥{amount}{pct}
    </span>
  );
}
