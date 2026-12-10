"use client";

import { useClerk } from "@clerk/nextjs";
import { LogOut, UserRoundCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/primitives";

function ClerkSignOutControls() {
  const { signOut } = useClerk();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOut({ redirectUrl: "/login" });
    } catch {
      router.replace("/login");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap justify-end gap-3">
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={() => void handleSignOut()}
      >
        <UserRoundCheck className="h-4 w-4" />
        <span>Switch account</span>
      </Button>
      <Button
        type="button"
        variant="danger"
        disabled={busy}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="h-4 w-4" />
        <span>{busy ? "Signing out..." : "Sign out"}</span>
      </Button>
    </div>
  );
}

function LocalDevSignOutControls() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      await fetch("/api/dev-session", { method: "DELETE" });
    } finally {
      setBusy(false);
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="danger"
        disabled={busy}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="h-4 w-4" />
        <span>{busy ? "Signing out..." : "Sign out"}</span>
      </Button>
    </div>
  );
}

export function SettingsSignOutControls({
  clerkConfigured,
}: {
  clerkConfigured: boolean;
}) {
  if (clerkConfigured) {
    return <ClerkSignOutControls />;
  }
  return <LocalDevSignOutControls />;
}
