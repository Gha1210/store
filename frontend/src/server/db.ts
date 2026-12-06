import { AsyncLocalStorage } from "node:async_hooks";
import mysql from "mysql2/promise";
import type { Pool, PoolConnection, FieldPacket, ResultSetHeader } from "mysql2/promise";
import { config } from "./config";

/**
 * MySQL / MariaDB access. Every connection works in UTC (DATETIME columns hold UTC) and in strict mode, so a
 * too-long text or a bad number fails instead of being silently cut, whatever the hosting server's defaults are.
 *
 * SQL is written with :named parameters, like the Java backend's NamedParameterJdbcTemplate; an array value
 * becomes a comma list (for IN (...)). Inside tx() every query runs on the transaction's connection.
 */

const INIT_SQL =
  "SET time_zone = '+00:00', sql_mode = 'STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'";

type Row = Record<string, any>;

const g = globalThis as unknown as { __storePool?: Pool };

export function pool(): Pool {
  if (!g.__storePool) {
    const c = config();
    const p = mysql.createPool({
      host: c.db.host,
      port: c.db.port,
      user: c.db.user,
      password: c.db.password,
      database: c.db.database,
      connectionLimit: c.db.poolSize,
      timezone: "Z",
      dateStrings: true,
      decimalNumbers: true,
      charset: "utf8mb4_unicode_ci",
      typeCast(field, next) {
        if (field.type === "DATETIME" || field.type === "TIMESTAMP") {
          const s = field.string();
          return s == null ? null : instant(s);
        }
        if (field.type === "NEWDECIMAL") {
          const s = field.string();
          return s == null ? null : Number(s);
        }
        return next();
      },
    });
    p.pool.on("connection", (conn) => {
      conn.query(INIT_SQL);
    });
    g.__storePool = p;
  }
  return g.__storePool;
}

/** "2026-12-06 10:00:00.120000" (UTC) -> "2026-12-06T10:00:00.120Z", the way Java prints an Instant. */
export function instant(s: string): string {
  const [d, t] = s.split(" ");
  const [hms, rawFrac = ""] = t.split(".");
  let frac = rawFrac;
  frac = frac.replace(/0+$/, "");
  if (frac.length) frac = "." + frac.padEnd(Math.ceil(frac.length / 3) * 3, "0");
  return `${d}T${hms}${frac}Z`;
}

const store = new AsyncLocalStorage<PoolConnection>();

/** :name -> ?, skipping quoted text and comments. Arrays expand to ?, ?, ? like Spring does. */
export function compile(sql: string, params: Row = {}): [string, unknown[]] {
  let out = "";
  const values: unknown[] = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "\\" && c !== "`") { j += 2; continue; }
        if (sql[j] === c) {
          if (sql[j + 1] === c) { j += 2; continue; }
          break;
        }
        j++;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "-" && sql[i + 1] === "-") {
      const j = sql.indexOf("\n", i);
      i = j < 0 ? sql.length : j;
      continue;
    }
    if (c === ":" && /[A-Za-z_]/.test(sql[i + 1] ?? "") && sql[i - 1] !== ":") {
      let j = i + 1;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const name = sql.slice(i + 1, j);
      if (!(name in params)) throw new Error(`SQL parameter :${name} is not provided`);
      const v = params[name];
      if (Array.isArray(v)) {
        if (!v.length) throw new Error(`SQL parameter :${name} is an empty list`);
        out += v.map(() => "?").join(", ");
        values.push(...v.map(norm));
      } else {
        out += "?";
        values.push(norm(v));
      }
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return [out, values];
}

function norm(v: unknown): unknown {
  return v === undefined ? null : v;
}

function conn(): PoolConnection | Pool {
  return store.getStore() ?? pool();
}

export async function query<T = Row>(sql: string, params?: Row): Promise<T[]> {
  const [s, v] = compile(sql, params);
  const [rows] = (await conn().query(s, v)) as [unknown, FieldPacket[]];
  return rows as T[];
}

export async function one<T = Row>(sql: string, params?: Row): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows.length ? rows[0] : null;
}

/** First column of the first row (like queryForObject). */
export async function value<T = any>(sql: string, params?: Row): Promise<T> {
  const r = await one<Row>(sql, params);
  if (!r) throw new Error("query returned no row");
  return Object.values(r)[0] as T;
}

/** First column of every row (like queryForList(sql, X.class)). */
export async function column<T = any>(sql: string, params?: Row): Promise<T[]> {
  const rows = await query<Row>(sql, params);
  return rows.map((r) => Object.values(r)[0] as T);
}

/** INSERT / UPDATE / DELETE: rows affected. */
export async function update(sql: string, params?: Row): Promise<number> {
  const [s, v] = compile(sql, params);
  const [res] = (await conn().query(s, v)) as [ResultSetHeader, FieldPacket[]];
  return res.affectedRows;
}

/** Runs an INSERT and returns the AUTO_INCREMENT id it created. */
export async function insert(sql: string, params?: Row): Promise<number> {
  const [s, v] = compile(sql, params);
  const [res] = (await conn().query(s, v)) as [ResultSetHeader, FieldPacket[]];
  if (!res.insertId) throw new Error("insert returned no id");
  return Number(res.insertId);
}

/** Runs fn in one transaction (joins the current one if there is one). Rolls back when fn throws. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (store.getStore()) return fn();
  const c = await pool().getConnection();
  try {
    await c.beginTransaction();
    const out = await store.run(c, fn);
    await c.commit();
    return out;
  } catch (e) {
    try { await c.rollback(); } catch { /* connection lost: nothing to undo */ }
    throw e;
  } finally {
    c.release();
  }
}

export function inTx(): boolean {
  return !!store.getStore();
}
