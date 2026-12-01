import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets phones on the Wi-Fi load the dev scripts (dev mode only; no effect on next start).
  // Home Wi-Fi and office Wi-Fi. Add the PC's IP here when it changes.
  allowedDevOrigins: ['192.168.1.164', '172.16.27.195'],
};

export default nextConfig;
