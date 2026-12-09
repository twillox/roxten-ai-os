import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { StateProvider } from "@/components/StateProvider";
import { Shell } from "@/components/Shell";

const head = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-head", weight: ["500", "600", "700", "800"], display: "swap" });
const body = Geist({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const code = Geist_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  title: "Roxten — your AI team",
  description: "Hire AI agents that answer customers, book appointments, handle email, market your business and get work done.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${head.variable} ${body.variable} ${code.variable}`}>
      <body>
        <StateProvider>
          <Shell>{children}</Shell>
        </StateProvider>
      </body>
    </html>
  );
}
