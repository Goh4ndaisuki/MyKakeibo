import { memo } from 'react';
import type { Entry } from '../../shared/types';
import { dayLabel, emo, yen } from '../utils';

interface Props {
  entry: Entry;
  showDate: boolean;
  onOpen: (e: Entry) => void;
}

export const EntryItem = memo(function EntryItem({ entry: e, showDate, onOpen }: Props) {
  const inc = e.type === 'income';
  const sub = [showDate ? dayLabel(e.date) : '', e.memo].filter(Boolean).join('・');
  return (
    <div className="item" onClick={() => onOpen(e)} role="button" tabIndex={0}>
      <div className={`ico${inc ? ' in' : ''}`}>{emo(e.category)}</div>
      <div className="body">
        <div className="t">
          {e.category}
          {e.tag && <span style={{ color: 'var(--text-2)', fontWeight: 600 }}> · {e.tag}</span>}
        </div>
        {sub && <div className="s">{sub}</div>}
      </div>
      <div className={`amt num${inc ? ' in' : ''}`}>{inc ? '+' : '−'}{yen(e.amount)}</div>
    </div>
  );
});
