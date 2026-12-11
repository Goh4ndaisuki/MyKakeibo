import { useMemo, useState } from 'react';
import { BalanceChart, type BalancePoint } from '../components/BalanceChart';
import { BreakdownRows } from '../components/BreakdownRows';
import { CompareRows } from '../components/CompareRows';
import { Delta } from '../components/Delta';
import { EntryItem } from '../components/EntryItem';
import { TrendChart, type MonthPoint, type Series } from '../components/TrendChart';
import { useStore } from '../store';
import type { Entry, EntryType, StatsFilter, StatsPage } from '../../shared/types';
import { STATS_PAGES } from '../components/StatsMenu';
import { addMonths, emo, groupSum, monthNum, prevRange, signed, sum, tkey, totals, TYPE_JA, upToDay, yen } from '../utils';

interface Props {
  ym: string;
  page: StatsPage;
  onPage: (p: StatsPage) => void;
  filter: StatsFilter;
  setFilter: (f: StatsFilter) => void;
  onOpen: (e: Entry) => void;
}


export function Stats({ ym, page, onPage, filter, setFilter, onOpen }: Props) {
  const { byMonth, settings } = useStore();
  const { type, tag } = filter;
  const [span, setSpan] = useState<6 | 12>(6);
  const month = byMonth.get(ym) ?? [];
  const prev = prevRange(ym);
  const prevMonth = useMemo(() => upToDay(byMonth.get(prev.ym) ?? [], prev.untilDay), [byMonth, prev.ym, prev.untilDay]);
  const cats = settings.categories[type];

  // 存在しないカテゴリで絞り込んだままにならないように
  const cat = filter.cat && (cats.includes(filter.cat) || month.some(e => e.type === type && e.category === filter.cat)) ? filter.cat : null;

  const match = useMemo(() => (e: Entry) =>
    e.type === type && (!cat || e.category === cat) && (tag === null || e.tag === tag), [type, cat, tag]);

  const typeList = useMemo(() => month.filter(e => e.type === type), [month, type]);
  const typeTotal = useMemo(() => sum(typeList), [typeList]);
  const filtered = useMemo(() => month.filter(match), [month, match]);
  const fTotal = useMemo(() => sum(filtered), [filtered]);
  const t = useMemo(() => totals(month), [month]);
  const prevTotal = useMemo(() => sum(prevMonth.filter(match)), [prevMonth, match]);
  const upIsGood = type === 'income';

  // 先月との比較（絞り込みなし：カテゴリ別、カテゴリ選択時：タグ別）
  const compareRows = useMemo((): [string, number, number][] | null => {
    const key = cat ? (e: Entry) => e.tag : (e: Entry) => e.category;
    const pick = (list: Entry[]) => list.filter(e => e.type === type && (!cat || e.category === cat));
    const curMap = new Map(groupSum(pick(month), key));
    const prevMap = new Map(groupSum(pick(prevMonth), key));
    const keys = [...new Set([...curMap.keys(), ...prevMap.keys()])];
    return keys
      .map((k): [string, number, number] => [k, curMap.get(k) ?? 0, prevMap.get(k) ?? 0])
      .sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  }, [cat, type, month, prevMonth]);

  const balance = useMemo((): BalancePoint[] =>
    Array.from({ length: span }, (_, i) => {
      const m = addMonths(ym, i - (span - 1));
      const tt = totals(byMonth.get(m) ?? []);
      return { ym: m, inc: tt.inc, exp: tt.exp };
    }), [ym, span, byMonth]);

  // タグの候補：設定済みのタグ＋この月の記録にあるタグ
  const tagChips = useMemo(() => {
    if (!cat) return { tags: [] as string[], hasNone: false };
    const inCat = typeList.filter(e => e.category === cat);
    const tags = [...new Set([...(settings.tags[tkey(type, cat)] ?? []), ...inCat.map(e => e.tag).filter(Boolean)])];
    return { tags, hasNone: inCat.some(e => !e.tag) };
  }, [cat, typeList, settings.tags, type]);

  const breakdown = useMemo(() => {
    if (!cat) return groupSum(typeList, e => e.category);
    if (tag === null) return groupSum(filtered, e => e.tag);
    return null;
  }, [cat, tag, typeList, filtered]);

  const path = [TYPE_JA[type], ...(cat ? [cat] : []), ...(tag !== null ? [tag || 'タグなし'] : [])];
  const color = type === 'income' ? 'var(--income)' : 'var(--series-income)';

  const trend = useMemo((): { months: MonthPoint[]; series: Series[] } => {
    const yms = Array.from({ length: span }, (_, i) => addMonths(ym, i - (span - 1)));
    if (!cat) {
      return {
        series: [{ name: '収入', color: 'var(--series-income)' }, { name: '支出', color: 'var(--series-expense)' }],
        months: yms.map(m => { const tt = totals(byMonth.get(m) ?? []); return { ym: m, vals: [tt.inc, tt.exp] }; })
      };
    }
    return {
      series: [{ name: [cat, ...(tag !== null ? [tag || 'タグなし'] : [])].join(' › '), color: type === 'income' ? 'var(--income)' : 'var(--series-expense)' }],
      months: yms.map(m => ({ ym: m, vals: [sum((byMonth.get(m) ?? []).filter(match))] }))
    };
  }, [ym, span, cat, tag, type, byMonth, match]);

  const setType = (t2: EntryType) => { if (t2 !== type) setFilter({ type: t2, cat: null, tag: null }); };
  const setCat = (c: string | null) => setFilter({ type, cat: c, tag: null });
  const setTag = (tg: string | null) => setFilter({ type, cat, tag: tg });

  const pick = (k: string) => {
    if (cat) { setTag(k); onPage('breakdown'); } else setCat(k);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const idx = STATS_PAGES.findIndex(p => p.id === page);
  const prevPage = STATS_PAGES[idx - 1];
  const nextPage = STATS_PAGES[idx + 1];
  const goPage = (p: StatsPage) => { onPage(p); window.scrollTo(0, 0); };

  const typeSeg = (
    <div className="seg" style={{ marginBottom: 10, background: 'var(--seg-bg)' }}>
      {(['expense', 'income'] as const).map(t2 => (
        <button key={t2} className={type === t2 ? 'on' : ''} onClick={() => setType(t2)}>{TYPE_JA[t2]}</button>
      ))}
    </div>
  );

  const filters = (withTags: boolean) => (
    <div className="filters">
      <div className="tagrow">
        <button className={`tag${cat ? '' : ' on'}`} onClick={() => setCat(null)}>すべて</button>
        {cats.map(c => (
          <button key={c} className={`tag${c === cat ? ' on' : ''}`} onClick={() => setCat(c)}>{emo(c)} {c}</button>
        ))}
      </div>
      {withTags && cat && (
        <div className="tagrow sub">
          <button className={`tag${tag === null ? ' on' : ''}`} onClick={() => setTag(null)}>{cat}のすべて</button>
          {tagChips.tags.map(tg => (
            <button key={tg} className={`tag${tg === tag ? ' on' : ''}`} onClick={() => setTag(tg)}>{tg}</button>
          ))}
          {tagChips.hasNone && <button className={`tag${tag === '' ? ' on' : ''}`} onClick={() => setTag('')}>タグなし</button>}
        </div>
      )}
    </div>
  );

  const spanSeg = (
    <span className="range-seg" role="group" aria-label="表示する期間">
      {([6, 12] as const).map(n => (
        <button key={n} className={span === n ? 'on' : ''} onClick={() => setSpan(n)}>{n}か月</button>
      ))}
    </span>
  );

  const pageNav = (
    <div className="page-nav">
      {prevPage && <button className="prev" onClick={() => goPage(prevPage.id)}>‹ {prevPage.label}</button>}
      {nextPage && <button className="next" onClick={() => goPage(nextPage.id)}>{nextPage.label} ›</button>}
    </div>
  );

  // 比較ページはタグで絞り込んでいると表が出せないので、カテゴリまでで比べる
  const compareCat = cat;

  return (
    <section className="view active">
      {page === 'breakdown' && (
        <>
          {typeSeg}
          {filters(true)}
          <div className="card fsum">
            <div className="path">
              {monthNum(ym)}月 ・ {path.map((p, i) => (
                <span key={i}>{i > 0 && ' › '}{i === path.length - 1 ? <b>{p}</b> : p}</span>
              ))}
            </div>
            <div className="tot num">{yen(fTotal)}</div>
            <div className="meta">
              {filtered.length}件
              {cat && typeTotal > 0 && `　${TYPE_JA[type]}全体の ${Math.round((fTotal / typeTotal) * 100)}%`}
              {!cat && <>　（収支 <span className={t.bal >= 0 ? 'pos' : 'neg'}>{signed(t.bal)}</span>）</>}
            </div>
            <div className="prevline">
              {prev.label} {yen(prevTotal)}　→　<Delta cur={fTotal} prev={prevTotal} upIsGood={upIsGood} />
            </div>
          </div>

          {breakdown && (
            <div className="card">
              <h2>{cat ? `${cat}のタグ別` : `カテゴリ別の${TYPE_JA[type]}`}</h2>
              {breakdown.length ? (
                <>
                  <BreakdownRows groups={breakdown} total={cat ? fTotal : typeTotal} color={color} withEmoji={!cat} onPick={pick} />
                  {!cat && <p className="note">カテゴリをタップするとタグ別の内訳が見られます</p>}
                </>
              ) : <div className="empty">{cat ? 'この月の記録がありません' : `${TYPE_JA[type]}の記録がありません`}</div>}
            </div>
          )}

          {cat && (
            <div className="card">
              <h2>明細（{filtered.length}件）</h2>
              {filtered.length
                ? filtered.map(e => <EntryItem key={e.id} entry={e} showDate onOpen={onOpen} />)
                : <div className="empty">この月の記録がありません</div>}
            </div>
          )}
        </>
      )}

      {page === 'compare' && (
        <>
          {typeSeg}
          {filters(false)}
          <div className="card">
            <h2>{compareCat ? `${compareCat}のタグ別` : `カテゴリ別の${TYPE_JA[type]}`}</h2>
            <p className="note" style={{ margin: '-6px 0 8px' }}>
              {prev.untilDay !== null ? `今月は途中なので、先月も${prev.untilDay}日までの金額で比べています` : `${monthNum(ym)}月と${prev.label}を比べています`}
            </p>
            {compareRows && compareRows.length ? (
              <CompareRows rows={compareRows} withEmoji={!compareCat} upIsGood={upIsGood} onPick={pick} />
            ) : <div className="empty">今月・先月とも記録がありません</div>}
            {!compareCat && compareRows && compareRows.length > 0 && <p className="note">カテゴリをタップするとタグ別に比べられます</p>}
          </div>
        </>
      )}

      {page === 'trend' && (
        <>
          {typeSeg}
          {filters(true)}
          <div className="card">
            <h2>{cat ? `${path.slice(1).join(' › ')}の推移` : '月ごとの収入と支出'}{spanSeg}</h2>
            {!cat && (
              <div className="legend">
                <span><i style={{ background: 'var(--series-income)' }} />収入</span>
                <span><i style={{ background: 'var(--series-expense)' }} />支出</span>
              </div>
            )}
            <TrendChart months={trend.months} series={trend.series} currentYm={ym} showBalance={!cat} />
            {!cat && <p className="note">カテゴリを選ぶと、そのカテゴリだけの推移になります</p>}
          </div>
        </>
      )}

      {page === 'balance' && (
        <>
          <div className="card">
            <div className="mini3">
              <div><small>収入</small><b className="num pos">{yen(t.inc)}</b></div>
              <div><small>支出</small><b className="num">{yen(t.exp)}</b></div>
              <div><small>収支</small><b className={`num ${t.bal >= 0 ? 'pos' : 'neg'}`}>{signed(t.bal)}</b></div>
            </div>
          </div>
          <div className="card">
            <h2>毎月の収支（直近{span}か月）{spanSeg}</h2>
            <div className="legend">
              <span><i style={{ background: 'var(--income)' }} />黒字（0より上）</span>
              <span><i style={{ background: 'var(--critical)' }} />赤字（0より下）</span>
            </div>
            <BalanceChart months={balance} currentYm={ym} />
          </div>
        </>
      )}

      {pageNav}
    </section>
  );
}
