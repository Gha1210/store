import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import { config } from "./config";

/**
 * Creates and updates the tables from db/migrations/V<n>__name.sql, in order, once each (like Flyway did).
 * Applied versions are kept in schema_migrations. A database Flyway already set up is picked up as it is.
 */
export function migrationsDir(): string {
  return process.env.MIGRATIONS_DIR || path.join(process.cwd(), "db", "migrations");
}

export async function migrate(): Promise<void> {
  const c = config().db;
  const conn = await mysql.createConnection({
    host: c.host, port: c.port, user: c.user, password: c.password, database: c.database,
    multipleStatements: true, timezone: "Z", charset: "utf8mb4_unicode_ci",
  });
  try {
    await conn.query(
      "SET time_zone = '+00:00', sql_mode = 'STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'",
    );
    const [lock] = (await conn.query("SELECT GET_LOCK('store_migrate', 120) AS got")) as any;
    if (!lock[0].got) throw new Error("Another process is migrating the database");
    try {
      await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
          version     INT PRIMARY KEY,
          description VARCHAR(200) NOT NULL,
          installed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      const [applied] = (await conn.query("SELECT version FROM schema_migrations")) as any;
      const done = new Set<number>(applied.map((r: any) => Number(r.version)));
      if (!done.size) {
        const [fw] = (await conn.query(
          "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'flyway_schema_history'",
        )) as any;
        if (Number(fw[0].n) > 0) {
          const [rows] = (await conn.query(
            "SELECT version, description FROM flyway_schema_history WHERE success = 1 AND version IS NOT NULL",
          )) as any;
          for (const r of rows) {
            await conn.query("INSERT IGNORE INTO schema_migrations (version, description) VALUES (?, ?)", [Number(r.version), r.description]);
            done.add(Number(r.version));
          }
        }
      }
      const files = readdirSync(migrationsDir())
        .map((f) => ({ f, m: f.match(/^V(\d+)__(.+)\.sql$/) }))
        .filter((x) => x.m)
        .map((x) => ({ file: x.f, version: Number(x.m![1]), description: x.m![2].replace(/_/g, " ") }))
        .sort((a, b) => a.version - b.version);
      for (const m of files) {
        if (done.has(m.version)) continue;
        const sql = readFileSync(path.join(migrationsDir(), m.file), "utf8");
        console.log(`Migrating database to version ${m.version} - ${m.description}`);
        await conn.query(sql);
        await conn.query("INSERT INTO schema_migrations (version, description) VALUES (?, ?)", [m.version, m.description]);
      }
    } finally {
      await conn.query("SELECT RELEASE_LOCK('store_migrate')");
    }
  } finally {
    await conn.end();
  }
}
