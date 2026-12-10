"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, UserPlus, Users } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { BottomSheet, useToast } from "@/components/ui/mobile-overlays";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { ContactSummary } from "@/types/domain";

export default function PeoplePage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => apiFetch<{ contacts: ContactSummary[] }>("/api/contacts"),
  });

  const contacts = data?.contacts ?? [];
  const totalReceivable = contacts.reduce(
    (s, c) => s + c.outstanding_receivable_paise,
    0
  );
  const totalPayable = contacts.reduce((s, c) => s + c.outstanding_payable_paise, 0);
  const netDebtPosition = totalReceivable - totalPayable;

  async function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/contacts", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          name: name.trim(),
          nickname: nickname.trim(),
          note: note.trim(),
        }),
      });
      setName("");
      setNickname("");
      setNote("");
      setShowAdd(false);
      showToast("Person added", "success");
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create person");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">People</h1>
          <p className="text-xs text-[#737373]">
            Borrowing and lending kept separate from expenses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setShowAdd(true)}>
            <UserPlus className="h-4 w-4" />
            <span>Add person</span>
          </Button>
          <Link
            href="/transactions/new?type=lend"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#202123] px-4 text-xs font-medium text-white hover:bg-[#101010]"
          >
            <Plus className="h-4 w-4" />
            <span>Lend / Borrow</span>
          </Link>
        </div>
      </header>

      {/* Compact 3-Metric Summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">To receive</span>
          <p className="mt-1 text-lg sm:text-xl font-semibold text-[#3E7E26] tabular-nums">
            {formatPaiseToInr(totalReceivable)}
          </p>
        </Card>
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">To repay</span>
          <p className="mt-1 text-lg sm:text-xl font-semibold text-[#962F2F] tabular-nums">
            {formatPaiseToInr(totalPayable)}
          </p>
        </Card>
        <Card className="col-span-2 p-3.5 sm:col-span-1 sm:p-4">
          <span className="text-[11px] text-[#737373]">Net debt position</span>
          <p className="mt-1 text-lg sm:text-xl font-semibold text-[#171717] tabular-nums">
            {formatPaiseToInr(netDebtPosition, { showSign: true })}
          </p>
        </Card>
      </div>

      {isLoading ? (
        <SkeletonCard className="h-48" />
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No people added yet"
          description="Add a friend or classmate to track money lent, money borrowed, and partial repayments."
          action={
            <Button onClick={() => setShowAdd(true)}>
              <UserPlus className="h-4 w-4" />
              <span>Add first person</span>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {contacts.map((person) => {
            const initial = person.name.trim().charAt(0).toUpperCase() || "?";
            const directionLabel =
              person.outstanding_receivable_paise > 0 &&
              person.outstanding_payable_paise > 0
                ? "Both ways"
                : person.outstanding_receivable_paise > 0
                ? "Owes you"
                : person.outstanding_payable_paise > 0
                ? "You owe"
                : "Settled";
            const directionTone =
              directionLabel === "Owes you"
                ? "income"
                : directionLabel === "You owe"
                ? "error"
                : directionLabel === "Both ways"
                ? "warning"
                : "neutral";

            return (
              <Link key={person.contact_id} href={`/people/${person.contact_id}`}>
                <Card className="flex min-h-[76px] items-center justify-between gap-3 transition-colors active:bg-[#FAFAFA] hover:border-[#202123]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#202123] text-sm font-semibold text-white">
                      {initial}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm sm:text-base font-semibold text-[#171717]">
                          {person.name}
                        </span>
                        <StatusPill tone={directionTone}>{directionLabel}</StatusPill>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-3 text-xs">
                        {person.outstanding_receivable_paise > 0 && (
                          <span className="font-medium text-[#3E7E26] tabular-nums">
                            +{formatPaiseToInr(person.outstanding_receivable_paise)}
                          </span>
                        )}
                        {person.outstanding_payable_paise > 0 && (
                          <span className="font-medium text-[#962F2F] tabular-nums">
                            -{formatPaiseToInr(person.outstanding_payable_paise)}
                          </span>
                        )}
                        {person.outstanding_receivable_paise === 0 &&
                          person.outstanding_payable_paise === 0 && (
                            <span className="text-[#737373]">No open balances</span>
                          )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#737373]" />
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add person"
        subtitle="Track lending and borrowing without phone contacts permissions."
      >
        <form onSubmit={handleCreateContact} className="space-y-3.5">
          {error && <p className="text-xs text-[#962F2F]">{error}</p>}
          <div>
            <FieldLabel htmlFor="person-name">Name</FieldLabel>
            <Input
              id="person-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav"
              required
            />
          </div>
          <div>
            <FieldLabel htmlFor="person-nick">Nickname (optional)</FieldLabel>
            <Input
              id="person-nick"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Roommate"
            />
          </div>
          <div>
            <FieldLabel htmlFor="person-note">Note (optional)</FieldLabel>
            <Input
              id="person-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Hostel block"
            />
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowAdd(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="flex-1">
              {submitting ? "Saving..." : "Create person"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
