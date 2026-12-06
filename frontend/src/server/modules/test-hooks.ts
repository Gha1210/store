import { api } from "../router";
import { throttle } from "../auth";
import { config } from "../config";
import { notFound } from "../http";
import { seedAdmin } from "../seed";

/**
 * Only when STORE_TEST_HOOKS=1 (the API tests): clears the login throttle between tests.
 * On the real site this path answers 404 like any unknown path.
 */
api.post("/api/public/test/reset-throttle", async () => {
  if (!config().testHooks) throw notFound("Not Found");
  throttle.clear();
  return { ok: true };
});

/** Runs the start-up admin seeder with the given settings, as a restart with those env values would. */
api.post("/api/public/test/seed-admin", async (c) => {
  if (!config().testHooks) throw notFound("Not Found");
  const b = (await c.body()) as { phone: string; password: string; name: string; reset: boolean };
  await seedAdmin({ phone: b.phone, password: b.password, name: b.name, reset: !!b.reset });
  return { ok: true };
});
