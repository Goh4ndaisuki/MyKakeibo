/**
 * 画面の明るさ（ライト / ダーク）の切り替え。
 * 端末ごとの好みなので同期はせず、この端末の localStorage に保存します。
 */
import { useEffect, useState } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'kakeibo-theme';
const BAR_COLOR = { light: '#f3f6fb', dark: '#0f1520' } as const;

const media = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export function loadTheme(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch { return 'system'; }
}

function resolve(pref: ThemePref): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return media()?.matches ? 'dark' : 'light';
}

/** <html data-theme> とブラウザのバーの色を反映 */
export function applyTheme(pref: ThemePref) {
  const mode = resolve(pref);
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[mode]);
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(loadTheme);

  useEffect(() => {
    applyTheme(pref);
    if (pref !== 'system') return;
    // 「端末の設定に合わせる」のときは、端末側の切り替えにも追従する
    const mq = media();
    const on = () => applyTheme('system');
    mq?.addEventListener('change', on);
    return () => mq?.removeEventListener('change', on);
  }, [pref]);

  const set = (p: ThemePref) => {
    try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch { /* 保存できなくても今回は反映 */ }
    setPref(p);
  };
  return [pref, set];
}
