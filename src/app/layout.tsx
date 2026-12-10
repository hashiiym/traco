import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "TRACO — Money, made clear.",
  description:
    "Privacy-focused personal finance management platform for students and hostelers. Track cash, bank wallets, Google Pay statements, and personal debts.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TRACO",
  },
};

export const viewport: Viewport = {
  themeColor: "#EDEDED",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#EDEDED] text-[#171717] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
