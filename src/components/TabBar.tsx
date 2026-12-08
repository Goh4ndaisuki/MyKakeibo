import type { ReactNode } from 'react';
import type { ViewId } from '../../shared/types';

const ICONS: Record<ViewId, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  stats: <path d="M5 20V11M12 20V5M19 20v-6" />,
  settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>
};
const LABELS: Record<ViewId, string> = { home: 'ホーム', list: '履歴', stats: '集計', settings: '設定' };

interface Props {
  view: ViewId;
  onChange: (v: ViewId) => void;
  onAdd: () => void;
}

export function TabBar({ view, onChange, onAdd }: Props) {
  const tab = (v: ViewId) => (
    <button key={v} className={view === v ? 'on' : ''} onClick={() => onChange(v)}>
      <svg viewBox="0 0 24 24">{ICONS[v]}</svg>{LABELS[v]}
    </button>
  );
  return (
    <nav className="tabs">
      {tab('home')}
      {tab('list')}
      <div className="fab-slot">
        <button className="fab" onClick={onAdd} aria-label="記録する">
          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>
      {tab('stats')}
      {tab('settings')}
    </nav>
  );
}

export { LABELS as VIEW_LABELS };
