"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, Smartphone } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type PwaEnv = "browser" | "installed" | "ios";

function subscribeNoop() {
  return () => {};
}

function getClientPwaEnv(): PwaEnv {
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;
  if (isStandalone) return "installed";
  const ua = window.navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) && !("MSStream" in window)) return "ios";
  return "browser";
}

function getServerPwaEnv(): PwaEnv {
  return "browser";
}

export function PwaInstallCard({ compact = false }: { compact?: boolean }) {
  const env = useSyncExternalStore(subscribeNoop, getClientPwaEnv, getServerPwaEnv);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [justInstalled, setJustInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setJustInstalled(true);
      setDeferredPrompt(null);
    }
  }

  const effectiveStatus: PwaEnv = justInstalled ? "installed" : env;
  if (compact && effectiveStatus === "installed") return null;

  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
          <Smartphone className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-[#171717]">
            Install Traco app
          </h2>
          <p className="mt-0.5 text-xs text-[#737373]">
            {effectiveStatus === "installed"
              ? "Running in standalone app mode."
              : effectiveStatus === "ios"
              ? "On Safari, tap Share then Add to Home Screen for full-screen standalone access."
              : deferredPrompt
              ? "Add Traco to your home screen for fast one-tap expense tracking."
              : "Use your browser menu (Install app / Add to Home Screen) to install Traco as a PWA."}
          </p>
        </div>
      </div>

      {deferredPrompt && effectiveStatus !== "installed" && (
        <Button type="button" size="sm" onClick={handleInstall} className="w-full sm:w-auto">
          <Download className="h-4 w-4" />
          <span>Install Traco</span>
        </Button>
      )}

      {effectiveStatus === "ios" && (
        <div className="flex items-center gap-2 rounded-2xl bg-[#F7F7F7] px-3.5 py-2.5 text-xs text-[#171717]">
          <Share className="h-4 w-4 shrink-0 text-[#737373]" />
          <span>
            Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>
          </span>
        </div>
      )}
    </Card>
  );
}
