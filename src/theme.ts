/**
 * 画面の明るさ（ライト / ダーク）の切り替え。
 * 初期値はライト。端末ごとの好みなので同期はせず、この端末の localStorage に保存します。
 */
import { useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark';
const KEY = 'kakeibo-theme';
const BAR_COLOR = { light: '#f3f6fb', dark: '#0f1520' } as const;

export function loadTheme(): ThemePref {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

/** <html data-theme> とブラウザのバーの色を反映 */
export function applyTheme(mode: ThemePref) {
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[mode]);
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(loadTheme);
  useEffect(() => { applyTheme(pref); }, [pref]);
  const set = (p: ThemePref) => {
    try { localStorage.setItem(KEY, p); } catch { /* 保存できなくても今回は反映 */ }
    setPref(p);
  };
  return [pref, set];
}
