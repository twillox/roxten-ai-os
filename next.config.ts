import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["nodemailer", "imapflow", "mailparser", "pg", "mysql2"],
  devIndicators: { appIsrStatus: false },
};

export default nextConfig;
