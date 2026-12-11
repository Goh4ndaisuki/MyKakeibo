import { useEffect } from 'react';
import type { StatsPage } from '../../shared/types';

export const STATS_PAGES: { id: StatsPage; label: string; desc: string; icon: string }[] = [
  { id: 'breakdown', label: '内訳', desc: 'カテゴリ・タグ別の金額と明細', icon: '🧾' },
  { id: 'compare', label: '先月比較', desc: 'カテゴリ・タグごとの先月との差', icon: '⚖️' },
  { id: 'trend', label: '推移', desc: '月ごとの収入・支出のグラフ', icon: '📊' },
  { id: 'balance', label: '収支', desc: '毎月の黒字・赤字のグラフ', icon: '📈' }
];
export const statsPageLabel = (p: StatsPage) => STATS_PAGES.find(x => x.id === p)?.label ?? '集計';

interface Props {
  open: boolean;
  page: StatsPage;
  onPick: (p: StatsPage) => void;
  onClose: () => void;
}

/** 集計のページを切り替える横からのメニュー */
export function StatsMenu({ open, page, onPick, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`sheet-bg${open ? ' show' : ''}`} onClick={onClose} />
      <aside className={`drawer${open ? ' show' : ''}`} aria-hidden={!open} aria-label="集計メニュー">
        <div className="drawer-head">
          <b>集計メニュー</b>
          <button className="x" onClick={onClose} aria-label="閉じる">✕</button>
        </div>
        {STATS_PAGES.map(p => (
          <button key={p.id} className={`drawer-item${p.id === page ? ' on' : ''}`} tabIndex={open ? 0 : -1}
            onClick={() => { onPick(p.id); onClose(); }}>
            <span className="e">{p.icon}</span>
            <span className="txt"><b>{p.label}</b><small>{p.desc}</small></span>
          </button>
        ))}
      </aside>
    </>
  );
}

export function MenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="menu-btn" onClick={onClick} aria-label="集計メニューを開く">
      <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
    </button>
  );
}
