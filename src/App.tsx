import { useCallback, useState } from 'react';
import { EntrySheet } from './components/EntrySheet';
import { MenuButton, StatsMenu, statsPageLabel } from './components/StatsMenu';
import { SyncBadge } from './components/SyncBadge';
import { TabBar, VIEW_LABELS } from './components/TabBar';
import { useStore } from './store';
import type { Entry, StatsFilter, StatsPage, ViewId } from '../shared/types';
import { useTheme } from './theme';
import { addMonths, currentYm, todayStr, ymLabel, ymOf } from './utils';
import { History } from './views/History';
import { Home } from './views/Home';
import { Settings } from './views/Settings';
import { Stats } from './views/Stats';

export function App() {
  const { ready, error } = useStore();
  const [view, setView] = useState<ViewId>('home');
  const [ym, setYm] = useState(currentYm);
  const [filter, setFilter] = useState<StatsFilter>({ type: 'expense', cat: null, tag: null });
  const [statsPage, setStatsPage] = useState<StatsPage>('breakdown');
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const [sheet, setSheet] = useState<{ open: boolean; entry: Entry | null }>({ open: false, entry: null });

  const go = useCallback((v: ViewId) => { setView(v); window.scrollTo(0, 0); }, []);
  const openEntry = useCallback((e: Entry) => setSheet({ open: true, entry: e }), []);
  const closeSheet = useCallback(() => setSheet(s => ({ ...s, open: false })), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const pickPage = useCallback((p: StatsPage) => { setStatsPage(p); window.scrollTo(0, 0); }, []);
  const onSaved = useCallback((date: string) => setYm(ymOf(date)), []);

  if (error) {
    return <main><div className="card empty" style={{ marginTop: 40 }}><span className="e">⚠️</span>データベースを開けませんでした<br />{error}</div></main>;
  }
  if (!ready) return <main><div className="empty" style={{ marginTop: 80 }}>読み込み中…</div></main>;

  const defaultDate = ym === currentYm() ? todayStr() : `${ym}-01`;

  return (
    <>
      <header className={view === 'stats' ? 'compact' : undefined}>
        <div className="head-l">
          {view === 'stats' && <MenuButton onClick={() => setMenuOpen(true)} />}
          <h1>{view === 'stats' ? statsPageLabel(statsPage) : VIEW_LABELS[view]}</h1>
          <SyncBadge />
        </div>
        <div className="month-nav" style={{ visibility: view === 'settings' ? 'hidden' : 'visible' }}>
          <button onClick={() => setYm(m => addMonths(m, -1))} aria-label="前の月">‹</button>
          <span className="num">{ymLabel(ym)}</span>
          <button onClick={() => setYm(m => addMonths(m, 1))} aria-label="次の月">›</button>
        </div>
      </header>

      <main>
        {view === 'home' && <Home ym={ym} onOpen={openEntry} go={go} />}
        {view === 'list' && <History ym={ym} onOpen={openEntry} />}
        {view === 'stats' && <Stats ym={ym} page={statsPage} onPage={setStatsPage} filter={filter} setFilter={setFilter} onOpen={openEntry} />}
        {view === 'settings' && <Settings theme={theme} setTheme={setTheme} />}
      </main>

      <TabBar view={view} onChange={go} onAdd={() => setSheet({ open: true, entry: null })} />
      <StatsMenu open={menuOpen && view === 'stats'} page={statsPage} onPick={pickPage} onClose={closeMenu} />
      <EntrySheet open={sheet.open} entry={sheet.entry} defaultDate={defaultDate} onClose={closeSheet} onSaved={onSaved} />
    </>
  );
}
