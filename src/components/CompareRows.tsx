import { emo, yen } from '../utils';
import { Delta } from './Delta';

interface Props {
  /** [名前, 今月, 先月] */
  rows: [string, number, number][];
  withEmoji: boolean;
  upIsGood: boolean;
  onPick?: (key: string) => void;
}

/** カテゴリ別・タグ別の「今月・先月・差」の一覧 */
export function CompareRows({ rows, withEmoji, upIsGood, onPick }: Props) {
  return (
    <div className="cmp">
      <div className="cmp-row head">
        <span />
        <span>今月</span>
        <span>先月</span>
        <span>差</span>
      </div>
      {rows.map(([k, cur, prev]) => (
        <div key={k} className={`cmp-row${onPick ? ' click' : ''}`} onClick={onPick ? () => onPick(k) : undefined} role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined}>
          <span className="name">{withEmoji && <span className="e">{emo(k)}</span>}{k === '' ? <span style={{ color: 'var(--text-2)' }}>タグなし</span> : k}</span>
          <span className="num">{yen(cur)}</span>
          <span className="num prev">{yen(prev)}</span>
          <span><Delta cur={cur} prev={prev} upIsGood={upIsGood} showPct={false} /></span>
        </div>
      ))}
    </div>
  );
}
