/** Thin helpers over the D1 binding. All SQL in the app goes through these. */
import { env } from "cloudflare:workers";

export type Param = string | number | null | undefined;
const clean = (params: Param[]) => params.map((p) => (p === undefined ? null : p));

export function stmt(sql: string, ...params: Param[]): D1PreparedStatement {
  return env.DB.prepare(sql).bind(...clean(params));
}

export async function all<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await stmt(sql, ...params).all<T>()).results;
}

export async function first<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T | null> {
  return stmt(sql, ...params).first<T>();
}

export async function run(sql: string, ...params: Param[]): Promise<void> {
  await stmt(sql, ...params).run();
}

/** Runs statements in order, in transactions of up to `size`. A failing chunk rolls back as a whole and throws. */
export async function batch(statements: D1PreparedStatement[], size = 40): Promise<void> {
  for (let i = 0; i < statements.length; i += size) await env.DB.batch(statements.slice(i, i + size));
}
