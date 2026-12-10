import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { Providers } from "@/components/providers";
import { TRACO_CLERK_APPEARANCE } from "@/lib/auth/clerk-appearance";
import { getClerkPublishableKey } from "@/lib/auth/config";

function resolveMetadataBase(): URL {
  const prodDomain =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (prodDomain) {
    const withProtocol = prodDomain.startsWith("http")
      ? prodDomain
      : `https://${prodDomain}`;
    return new URL(withProtocol);
  }
  return new URL("https://traco.vercel.app");
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "Traco",
  title: {
    default: "Traco — Money, made clear.",
    template: "%s | Traco",
  },
  description: "Track expenses, wallets and personal debts.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Traco",
  },
  openGraph: {
    type: "website",
    siteName: "Traco",
    title: "Traco — Money, made clear.",
    description: "Track expenses, wallets and personal debts.",
    url: "/",
    images: [
      {
        url: "/brand/social-preview.png",
        width: 1200,
        height: 630,
        alt: "Traco — Money, made clear.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Traco — Money, made clear.",
    description: "Track expenses, wallets and personal debts.",
    images: ["/brand/social-preview.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#202123",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const publishableKey = getClerkPublishableKey();
  const content = (
    <html lang="en">
      <body className="min-h-screen bg-[#EDEDED] text-[#171717] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );

  if (!publishableKey) {
    return content;
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/login"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/dashboard"
      signUpFallbackRedirectUrl="/onboarding"
      appearance={TRACO_CLERK_APPEARANCE}
    >
      {content}
    </ClerkProvider>
  );
}
