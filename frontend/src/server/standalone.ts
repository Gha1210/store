import http from "node:http";
import { handle } from "./router";

/**
 * Runs the API on its own HTTP port, without Next.js: used by the API tests (`npm run api`).
 * The website itself serves the same handler inside Next.js.
 */
const port = Number(process.env.API_PORT || 8090);

http
  .createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
        else if (v != null) headers.set(k, v);
      }
      const method = req.method ?? "GET";
      const request = new Request(`http://localhost:${port}${req.url}`, {
        method,
        headers,
        body: method === "GET" || method === "HEAD" || !body.length ? undefined : body,
      });
      const out = await handle(request);
      const h: Record<string, string> = {};
      out.headers.forEach((v, k) => (h[k] = v));
      res.writeHead(out.status, h);
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) {
      console.error(e);
      res.writeHead(500);
      res.end();
    }
  })
  .listen(port, () => console.log(`Store API listening on http://localhost:${port}`));
