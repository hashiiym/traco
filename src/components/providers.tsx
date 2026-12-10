"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { WifiOff } from "lucide-react";
import { ToastHost } from "@/components/ui/mobile-overlays";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const update = () => setIsOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore service worker registration errors in unsupported contexts
      });
    }

    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        {isOffline && (
          <div
            role="status"
            className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-[#202123] px-4 py-2 text-xs font-medium text-white"
          >
            <WifiOff className="h-3.5 w-3.5" />
            <span>
              You are offline. Unsaved form entries stay on screen, and live balances will sync when connected.
            </span>
          </div>
        )}
        <ToastHost>{children}</ToastHost>
      </MotionConfig>
    </QueryClientProvider>
  );
}
