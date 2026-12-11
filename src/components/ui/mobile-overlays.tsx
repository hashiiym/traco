"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { Button } from "./primitives";
import { cn } from "@/lib/utils/cn";

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="fixed inset-0 bg-black/40 transition-opacity duration-200"
      />
      <div className="relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-[26px] bg-white shadow-xl sm:max-w-lg sm:rounded-[26px]">
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#DDDDDD] sm:hidden" />
        <div className="flex items-start justify-between gap-3 border-b border-[#EDEDED] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#171717]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#737373]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#737373] hover:bg-[#F5F5F5] hover:text-[#171717]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="border-t border-[#EDEDED] bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  loading?: boolean;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            onClick={onConfirm}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            {loading ? "Processing..." : confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed text-[#737373]">{description}</p>
    </BottomSheet>
  );
}

export interface ToastAction {
  label: string;
  onClick: () => Promise<void> | void;
}

export interface ToastOptions {
  tone?: "neutral" | "success" | "error";
  durationMs?: number;
  action?: ToastAction;
}

interface ToastItem {
  id: number;
  message: string;
  tone: "neutral" | "success" | "error";
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (
    message: string,
    toneOrOptions?: ToastItem["tone"] | ToastOptions
  ) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastHost({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const showToast = useCallback(
    (
      message: string,
      toneOrOptions: ToastItem["tone"] | ToastOptions = "neutral"
    ) => {
      const options: ToastOptions =
        typeof toneOrOptions === "string"
          ? { tone: toneOrOptions }
          : toneOrOptions;
      const tone = options.tone ?? "neutral";
      const durationMs = options.durationMs ?? (options.action ? 10_000 : 3200);
      const id = Date.now() + Math.floor(Math.random() * 1000);

      setToasts((prev) => [
        ...prev.slice(-2),
        { id, message, tone, action: options.action },
      ]);
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    []
  );

  async function handleAction(toast: ToastItem) {
    if (!toast.action || pendingId === toast.id) return;
    const timer = timersRef.current.get(toast.id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(toast.id);
    }
    setPendingId(toast.id);
    try {
      await toast.action.onClick();
    } finally {
      setPendingId((cur) => (cur === toast.id ? null : cur));
      dismissToast(toast.id);
    }
  }

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={cn(
                "pointer-events-auto flex max-w-md items-center gap-2.5 rounded-full px-4 py-2 text-xs font-medium text-white shadow-lg",
                t.tone === "error"
                  ? "bg-[#B84545]"
                  : t.tone === "success"
                  ? "bg-[#202123]"
                  : "bg-[#101010]"
              )}
            >
              <span className="truncate">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  disabled={pendingId === t.id}
                  onClick={() => void handleAction(t)}
                  className="inline-flex min-h-[32px] shrink-0 items-center rounded-full bg-[#67F542] px-3 text-[11px] font-semibold text-[#101010] transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {pendingId === t.id ? "Undoing..." : t.action.label}
                </button>
              )}
              {t.action && (
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
