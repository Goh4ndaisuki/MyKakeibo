import { useRef, useState } from 'react';
import { monthNum, niceStep, shortYen, signed, yen } from '../utils';

export interface BalancePoint { ym: string; inc: number; exp: number }

interface Props {
  months: BalancePoint[];
  currentYm: string;
}

const W = 340, H = 190, L = 44, R = 4, T = 8, B = 24;

/**
 * 毎月の収支（収入 − 支出）の棒グラフ。
 * 黒字は 0 より上、赤字は 0 より下に伸びる。色だけに頼らず、ツールチップに符号付きの金額を出す。
 */
export function BalanceChart({ months, currentYm }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; left: number } | null>(null);

  const vals = months.map(m => m.inc - m.exp);
  const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
  const step = niceStep(Math.max(1, hi - lo) / 4);
  const top = Math.ceil(hi / step) * step;
  const bottom = Math.floor(lo / step) * step;
  const range = Math.max(step, top - bottom);
  const y = (v: number) => T + (H - T - B) * ((top - v) / range);
  const gw = (W - L - R) / Math.max(1, months.length);
  const bw = Math.min(20, gw * 0.5);
  const many = months.length > 8;

  const ticks: number[] = [];
  for (let v = bottom; v <= top + 1e-9; v += step) ticks.push(v);

  const bar = (x: number, w: number, v: number) => {
    const y0 = y(0), y1 = y(v), h = Math.max(2, Math.abs(y1 - y0)), r = Math.min(4, h, w / 2);
    if (v >= 0) {
      const yt = y0 - h;
      return `M${x},${y0} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + w - r} Q${x + w},${yt} ${x + w},${yt + r} V${y0} Z`;
    }
    const yb = y0 + h;
    return `M${x},${y0} V${yb - r} Q${x},${yb} ${x + r},${yb} H${x + w - r} Q${x + w},${yb} ${x + w},${yb - r} V${y0} Z`;
  };

  const onPointer = (i: number, el: SVGRectElement) => {
    const wb = wrap.current?.getBoundingClientRect();
    if (!wb) return;
    const rb = el.getBoundingClientRect();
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
            <div>収支 {signed(hm.inc - hm.exp)}（{hm.inc - hm.exp >= 0 ? '黒字' : '赤字'}）</div>
            <div>収入 {yen(hm.inc)} ／ 支出 {yen(hm.exp)}</div>
          </>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="毎月の収支（黒字・赤字）" onPointerLeave={() => setHover(null)}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--text-2)' : 'var(--grid)'} strokeWidth={v === 0 ? 1.2 : 1} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end">{v < 0 ? '−' : ''}{shortYen(Math.abs(v))}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const cx = L + gw * i + gw / 2;
          const v = vals[i] ?? 0;
          const showLabel = !many || i % 2 === (months.length - 1) % 2 || m.ym === currentYm;
          return (
            <g key={m.ym}>
              {(m.inc > 0 || m.exp > 0) && <path d={bar(cx - bw / 2, bw, v)} fill={v >= 0 ? 'var(--income)' : 'var(--critical)'} />}
              {showLabel && (
                <text x={cx} y={H - 6} textAnchor="middle" style={m.ym === currentYm ? { fontWeight: 700, fill: 'var(--text)' } : undefined}>
                  {monthNum(m.ym)}月
                </text>
              )}
              <rect x={L + gw * i} y={T} width={gw} height={H - T} fill="transparent"
                onPointerMove={e => onPointer(i, e.currentTarget)} onPointerDown={e => onPointer(i, e.currentTarget)} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
