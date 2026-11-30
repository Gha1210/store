import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Our pages read cookies on the server (login session), so they are dynamic.
  // Cache Components would force extra Suspense wrappers; keep it off for now.
  cacheComponents: false,
};

export default nextConfig;
