import { useRef, useState } from 'react';
import { monthNum, niceStep, shortYen, signed, yen } from '../utils';

export interface Series { name: string; color: string }
export interface MonthPoint { ym: string; vals: number[] }

interface Props {
  months: MonthPoint[];
  series: Series[];
  currentYm: string;
  /** 2系列（収入・支出）のとき、ツールチップに収支を出す */
  showBalance?: boolean;
}

const W = 340, H = 190, L = 40, R = 4, T = 8, B = 24;

/** 直近の月ごとの棒グラフ（タップ／ホバーで数値表示） */
export function TrendChart({ months, series, currentYm, showBalance = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; left: number } | null>(null);

  const n = series.length;
  const max = Math.max(1, ...months.flatMap(m => m.vals));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const gw = (W - L - R) / Math.max(1, months.length);
  const bw = n === 1 ? Math.min(22, gw * 0.45) : Math.min(14, gw * 0.3);

  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);

  const bar = (x: number, w: number, v: number) => {
    const h = Math.max(2, y(0) - y(v)), r = Math.min(4, h, w / 2), yt = y(0) - h;
    return `M${x},${y(0)} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + w - r} Q${x + w},${yt} ${x + w},${yt + r} V${y(0)} Z`;
  };

  const onPointer = (i: number, el: SVGRectElement) => {
    const wb = wrap.current?.getBoundingClientRect();
    const rb = el.getBoundingClientRect();
    if (!wb) return;
    // ツールチップの中心を棒の位置に合わせ、カードの外にはみ出さないよう左右を制限
    const half = 70;
    setHover({ i, left: Math.max(half, Math.min(rb.left - wb.left + rb.width / 2, wb.width - half)) });
  };

  const hm = hover ? months[hover.i] : undefined;

  return (
    <div className="chart-wrap" ref={wrap}>
      <div className="tip" style={{ display: hm ? 'block' : 'none', left: hover?.left ?? 0, top: -6, transform: 'translateX(-50%)' }}>
        {hm && (
          <>
            <b>{hm.ym.replace('-', '年')}月</b>
            {series.map((s, j) => <div key={s.name}>{n > 1 ? `${s.name} ` : ''}{yen(hm.vals[j] ?? 0)}</div>)}
            {showBalance && <div>収支 {signed((hm.vals[0] ?? 0) - (hm.vals[1] ?? 0))}</div>}
          </>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="月ごとの推移" onPointerLeave={() => setHover(null)}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--grid)" strokeWidth={1} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end">{shortYen(v)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const cx = L + gw * i + gw / 2;
          const x0 = cx - (n * bw + (n - 1) * 2) / 2;
          return (
            <g key={m.ym}>
              {m.vals.map((v, j) => v > 0 && <path key={j} d={bar(x0 + j * (bw + 2), bw, v)} fill={series[j]?.color} />)}
              {(months.length <= 8 || i % 2 === (months.length - 1) % 2 || m.ym === currentYm) && (
                <text x={cx} y={H - 6} textAnchor="middle" style={m.ym === currentYm ? { fontWeight: 700, fill: 'var(--text)' } : undefined}>
                  {monthNum(m.ym)}月
                </text>
              )}
              <rect
                x={L + gw * i} y={T} width={gw} height={H - T} fill="transparent"
                onPointerMove={e => onPointer(i, e.currentTarget)}
                onPointerDown={e => onPointer(i, e.currentTarget)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
