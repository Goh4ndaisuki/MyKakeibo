import { useMemo } from 'react';
import { BreakdownRows } from '../components/BreakdownRows';
import { EntryItem } from '../components/EntryItem';
import { TrendChart, type MonthPoint, type Series } from '../components/TrendChart';
import { useStore } from '../store';
import type { Entry, EntryType, StatsFilter } from '../../shared/types';
import { addMonths, emo, groupSum, monthNum, signed, sum, tkey, totals, TYPE_JA, yen } from '../utils';

interface Props {
  ym: string;
  filter: StatsFilter;
  setFilter: (f: StatsFilter) => void;
  onOpen: (e: Entry) => void;
}

const TREND_MONTHS = 6;

export function Stats({ ym, filter, setFilter, onOpen }: Props) {
  const { byMonth, settings } = useStore();
  const { type, tag } = filter;
  const month = byMonth.get(ym) ?? [];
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
    const yms = Array.from({ length: TREND_MONTHS }, (_, i) => addMonths(ym, i - (TREND_MONTHS - 1)));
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
  }, [ym, cat, tag, type, byMonth, match]);

  const setType = (t2: EntryType) => { if (t2 !== type) setFilter({ type: t2, cat: null, tag: null }); };
  const setCat = (c: string | null) => setFilter({ type, cat: c, tag: null });
  const setTag = (tg: string | null) => setFilter({ type, cat, tag: tg });

  return (
    <section className="view active">
      <div className="seg" style={{ marginBottom: 10, background: '#e4eaf3' }}>
        {(['expense', 'income'] as const).map(t2 => (
          <button key={t2} className={type === t2 ? 'on' : ''} onClick={() => setType(t2)}>{TYPE_JA[t2]}</button>
        ))}
      </div>

      <div className="filters">
        <div className="tagrow">
          <button className={`tag${cat ? '' : ' on'}`} onClick={() => setCat(null)}>すべて</button>
          {cats.map(c => (
            <button key={c} className={`tag${c === cat ? ' on' : ''}`} onClick={() => setCat(c)}>{emo(c)} {c}</button>
          ))}
        </div>
        {cat && (
          <div className="tagrow sub">
            <button className={`tag${tag === null ? ' on' : ''}`} onClick={() => setTag(null)}>{cat}のすべて</button>
            {tagChips.tags.map(tg => (
              <button key={tg} className={`tag${tg === tag ? ' on' : ''}`} onClick={() => setTag(tg)}>{tg}</button>
            ))}
            {tagChips.hasNone && <button className={`tag${tag === '' ? ' on' : ''}`} onClick={() => setTag('')}>タグなし</button>}
          </div>
        )}
      </div>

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
          {!cat && <>　（収入 {yen(t.inc)} ／ 支出 {yen(t.exp)} ／ 収支 <span className={t.bal >= 0 ? 'pos' : 'neg'}>{signed(t.bal)}</span>）</>}
        </div>
      </div>

      {breakdown && (
        <div className="card">
          <h2>{cat ? `${cat}のタグ別` : `カテゴリ別の${TYPE_JA[type]}`}</h2>
          {breakdown.length ? (
            <>
              <BreakdownRows
                groups={breakdown} total={cat ? fTotal : typeTotal} color={color} withEmoji={!cat}
                onPick={k => { if (cat) setTag(k); else setCat(k); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              />
              {!cat && <p className="note">カテゴリをタップするとタグ別の内訳が見られます</p>}
            </>
          ) : <div className="empty">{cat ? 'この月の記録がありません' : `${TYPE_JA[type]}の記録がありません`}</div>}
        </div>
      )}

      <div className="card">
        <h2>{cat ? `${path.slice(1).join(' › ')}の推移（直近${TREND_MONTHS}か月）` : `月ごとの収支（直近${TREND_MONTHS}か月）`}</h2>
        {!cat && (
          <div className="legend">
            <span><i style={{ background: 'var(--series-income)' }} />収入</span>
            <span><i style={{ background: 'var(--series-expense)' }} />支出</span>
          </div>
        )}
        <TrendChart months={trend.months} series={trend.series} currentYm={ym} showBalance={!cat} />
      </div>

      {cat && (
        <div className="card">
          <h2>明細（{filtered.length}件）</h2>
          {filtered.length
            ? filtered.map(e => <EntryItem key={e.id} entry={e} showDate onOpen={onOpen} />)
            : <div className="empty">この月の記録がありません</div>}
        </div>
      )}
    </section>
  );
}
