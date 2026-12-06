import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Our pages read cookies on the server (login session), so they are dynamic.
  // Cache Components would force extra Suspense wrappers; keep it off for now.
  cacheComponents: false,
  // Dev only: let phones on the local Wi-Fi or a phone hotspot load dev assets/HMR.
  allowedDevOrigins: ["192.168.*.*", "172.20.*.*", "10.*.*.*"],
};

export default nextConfig;
