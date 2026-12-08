import { emo, yen } from '../utils';

interface Props {
  groups: [string, number][];
  total: number;
  color: string;
  withEmoji: boolean;
  onPick: (key: string) => void;
}

/** カテゴリ別・タグ別の横棒（タップで絞り込み） */
export function BreakdownRows({ groups, total, color, withEmoji, onPick }: Props) {
  const max = groups[0]?.[1] ?? 1;
  return (
    <>
      {groups.map(([k, v]) => (
        <div key={k} className={`catrow click${withEmoji ? '' : ' t'}`} onClick={() => onPick(k)} role="button" tabIndex={0}>
          {withEmoji && <span className="e">{emo(k)}</span>}
          <span className="name">{k === '' ? <span style={{ color: 'var(--text-2)' }}>タグなし</span> : k}</span>
          <div className="track"><div className="fill" style={{ width: `${(v / max) * 100}%`, background: color }} /></div>
          <span className="v num">
            {yen(v)}<small>{total ? Math.round((v / total) * 100) : 0}%</small><span className="chev">›</span>
          </span>
        </div>
      ))}
    </>
  );
}
