import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.join(process.cwd(), "public");

describe("Traco branding assets & PWA manifest", () => {
  it("contains all required brand, favicon, and PWA icon files", () => {
    const requiredFiles = [
      "favicon.ico",
      "manifest.webmanifest",
      "sw.js",
      "brand/logo-light.png",
      "brand/logo-dark.png",
      "brand/app-icon.png",
      "brand/symbol-small.png",
      "brand/social-preview.png",
      "brand/oauth-logo-120.png",
      "icons/favicon-16x16.png",
      "icons/favicon-32x32.png",
      "icons/apple-touch-icon.png",
      "icons/icon-192.png",
      "icons/icon-512.png",
      "icons/maskable-192.png",
      "icons/maskable-512.png",
    ];

    for (const rel of requiredFiles) {
      const full = path.join(PUBLIC_DIR, rel);
      expect(fs.existsSync(full), `Missing ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(0);
    }
  });

  it("configures manifest.webmanifest with Traco branding, standard & maskable icons", () => {
    const raw = fs.readFileSync(path.join(PUBLIC_DIR, "manifest.webmanifest"), "utf8");
    const manifest = JSON.parse(raw) as {
      name: string;
      short_name: string;
      description: string;
      start_url: string;
      scope: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
    };

    expect(manifest.name).toBe("Traco — Personal Finance");
    expect(manifest.short_name).toBe("Traco");
    expect(manifest.description).toBe("Track expenses, wallets and personal debts.");
    expect(manifest.start_url).toBe("/dashboard");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toBe("#EDEDED");
    expect(manifest.theme_color).toBe("#202123");

    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: "/icons/icon-192.png", sizes: "192x192", purpose: "any" }),
        expect.objectContaining({ src: "/icons/icon-512.png", sizes: "512x512", purpose: "any" }),
        expect.objectContaining({ src: "/icons/maskable-192.png", sizes: "192x192", purpose: "maskable" }),
        expect.objectContaining({ src: "/icons/maskable-512.png", sizes: "512x512", purpose: "maskable" }),
      ])
    );
  });

  it("keeps auth, session, and API routes excluded from service worker caching and removes session HTML from precache", () => {
    const sw = fs.readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf8");
    expect(sw).toContain("traco-static-v7");
    expect(sw).toContain('"/api/"');
    expect(sw).toContain('"/__clerk"');
    expect(sw).toContain('"/login"');
    expect(sw).toContain('"/sign-up"');
    expect(sw).toContain('"/savings"');
    expect(sw).toContain('"/wishlist"');
    expect(sw).toContain('url.pathname === "/"');
    // Ensure "/" HTML is not in STATIC_ASSET_ALLOWLIST precaching
    const allowlistBlock = sw.match(/STATIC_ASSET_ALLOWLIST\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? "";
    expect(allowlistBlock).not.toContain('"/"');
  });
});
