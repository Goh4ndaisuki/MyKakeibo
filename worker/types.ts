/**
 * Worker で使う Cloudflare の型（必要な部分だけ）。
 * `@cloudflare/workers-types` の D1Database 等と同じ形なので、そのまま本物を受け取れる。
 */
import type { AuthEnv } from './auth';

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  /** 複数の文を1つのトランザクションでまとめて実行（1回の問い合わせとして数えられる） */
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}
export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env extends AuthEnv {
  DB: D1Database;
  ASSETS: Fetcher;
}
