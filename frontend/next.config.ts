import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Our pages read cookies on the server (login session), so they are dynamic.
  // Cache Components would force extra Suspense wrappers; keep it off for now.
  cacheComponents: false,
  // The store API (src/server) talks to MySQL with mysql2: load it from node_modules, do not bundle it.
  serverExternalPackages: ["mysql2"],
  // Dev only: let phones on the local Wi-Fi or a phone hotspot load dev assets/HMR.
  allowedDevOrigins: ["192.168.*.*", "172.20.*.*", "10.*.*.*"],
};

export default nextConfig;
