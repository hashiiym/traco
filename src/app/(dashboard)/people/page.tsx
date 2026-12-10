"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, UserPlus, Users } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { ContactSummary } from "@/types/domain";

export default function PeoplePage() {
  const queryClient = useQueryClient();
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
  const totalReceivable = contacts.reduce((s, c) => s + c.outstanding_receivable_paise, 0);
  const totalPayable = contacts.reduce((s, c) => s + c.outstanding_payable_paise, 0);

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
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create person");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">People</h1>
          <p className="text-xs text-[#737373]">
            Personal borrowing and lending separated from ordinary expenses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setShowAdd((p) => !p)}>
            <UserPlus className="h-4 w-4" />
            <span>Add person</span>
          </Button>
          <Link
            href="/transactions/new?type=lend"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-xs font-medium text-white hover:bg-[#101010]"
          >
            <Plus className="h-4 w-4" />
            <span>Record lend / borrow</span>
          </Link>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <span className="text-xs text-[#737373]">Total to receive</span>
          <p className="mt-1.5 text-2xl font-semibold text-[#3E7E26] tabular-nums">
            {formatPaiseToInr(totalReceivable)}
          </p>
        </Card>
        <Card>
          <span className="text-xs text-[#737373]">Total to repay</span>
          <p className="mt-1.5 text-2xl font-semibold text-[#962F2F] tabular-nums">
            {formatPaiseToInr(totalPayable)}
          </p>
        </Card>
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreateContact} className="space-y-3">
            <h2 className="text-sm font-semibold">Add new person</h2>
            {error && (
              <p className="text-xs text-[#962F2F]">{error}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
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
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Create person"}
              </Button>
            </div>
          </form>
        </Card>
      )}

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
          {contacts.map((person) => (
            <Link key={person.contact_id} href={`/people/${person.contact_id}`}>
              <Card className="flex items-center justify-between gap-4 transition-colors hover:border-[#202123]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-base font-semibold text-[#171717]">
                      {person.name}
                    </span>
                    {person.nickname && (
                      <StatusPill>{person.nickname}</StatusPill>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs">
                    <span className="text-[#3E7E26] tabular-nums">
                      Receivable: {formatPaiseToInr(person.outstanding_receivable_paise)}
                    </span>
                    <span className="text-[#962F2F] tabular-nums">
                      Payable: {formatPaiseToInr(person.outstanding_payable_paise)}
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#737373]" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
