import type { SyncState } from '../../shared/types';
import { useStore } from '../store';
import { relogin } from '../sync';

/** 同期状態を、色だけでなく記号と文字で表す */
export function syncLabel(s: SyncState): { icon: string; text: string; tone: 'ok' | 'busy' | 'warn' | 'bad' } {
  switch (s.kind) {
    case 'synced': return { icon: '✓', text: '同期済み', tone: 'ok' };
    case 'syncing': return { icon: '↻', text: '同期中', tone: 'busy' };
    case 'pending': return { icon: '↑', text: `未送信 ${s.count}`, tone: 'warn' };
    case 'offline': return { icon: '⚡', text: s.count ? `オフライン・未送信 ${s.count}` : 'オフライン', tone: 'warn' };
    case 'login': return { icon: '🔒', text: '要ログイン', tone: 'bad' };
    case 'error': return { icon: '⚠', text: '同期エラー', tone: 'bad' };
  }
}

/** ヘッダーの同期状態。タップで同期（ログイン切れならログイン画面へ） */
export function SyncBadge() {
  const { sync, syncNow } = useStore();
  const l = syncLabel(sync);
  const onClick = () => (sync.kind === 'login' ? relogin() : void syncNow());
  return (
    <button className={`sync-badge ${l.tone}`} onClick={onClick} aria-label={`同期状態：${l.text}。タップで${sync.kind === 'login' ? 'ログイン' : '同期'}`}>
      <span className={sync.kind === 'syncing' ? 'spin' : undefined} aria-hidden>{l.icon}</span>
      <span className="t">{sync.kind === 'offline' ? 'オフライン' : l.text}</span>
    </button>
  );
}
