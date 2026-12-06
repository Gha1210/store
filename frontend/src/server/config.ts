/**
 * Settings from environment variables. The names match the old Spring Boot backend, so the same values work.
 *
 * Database: DB_URL (mysql://, mariadb:// or jdbc:mariadb://host:port/name) with DB_USER / DB_PASSWORD,
 * or DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD.
 */
export type Config = ReturnType<typeof load>;

let cached: Config | null = null;

export function config(): Config {
  if (!cached) cached = load();
  return cached;
}

/** Tests change environment variables between runs. */
export function resetConfig() {
  cached = null;
}

function env(name: string, fallback = ""): string {
  const v = process.env[name];
  return v == null || v === "" ? fallback : v;
}

function load() {
  let host = env("DB_HOST", "localhost");
  let port = Number(env("DB_PORT", "3307"));
  let database = env("DB_NAME", "store");
  const url = env("DB_URL");
  if (url) {
    const m = url.replace(/^jdbc:/, "").match(/^(?:mysql|mariadb):\/\/([^:/?]+)(?::(\d+))?\/([^?]+)/);
    if (!m) throw new Error("DB_URL must look like mysql://host:3306/database");
    host = m[1];
    port = m[2] ? Number(m[2]) : 3306;
    database = decodeURIComponent(m[3]);
  }
  const siteUrl = env("SITE_URL", "http://localhost:3000").replace(/\/+$/, "");
  return {
    db: {
      host,
      port,
      database,
      user: env("DB_USER", "store"),
      password: env("DB_PASSWORD", "store"),
      poolSize: Number(env("DB_POOL_SIZE", "8")),
    },
    jwtSecret: env("JWT_SECRET"),
    jwtMinutes: 720,
    admin: {
      phone: env("ADMIN_PHONE"),
      password: env("ADMIN_PASSWORD"),
      name: env("ADMIN_NAME", "Admin"),
      reset: env("ADMIN_RESET") === "true",
    },
    storage: {
      supabaseUrl: env("SUPABASE_URL"),
      supabaseKey: env("SUPABASE_SERVICE_KEY"),
      supabaseBucket: env("SUPABASE_BUCKET", "product-images"),
      localDir: env("UPLOAD_DIR", "uploads"),
      publicBaseUrl: env("PUBLIC_BASE_URL", siteUrl).replace(/\/+$/, ""),
    },
    /** Only for the API tests: allows POST /api/test/reset. Never set it on the real site. */
    testHooks: env("STORE_TEST_HOOKS") === "1",
  };
}
