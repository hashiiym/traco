"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
  SkeletonCard,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/mobile-overlays";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { istDatetimeLocalToUtcIso, toIstDatetimeLocalValue } from "@/lib/utils/dates";
import { parseInrToPaise } from "@/lib/utils/money";
import type {
  CategoryRecord,
  ContactSummary,
  PaymentMethod,
  TransactionRecord,
  TransactionType,
  WalletWithBalance,
} from "@/types/domain";

const LAST_WALLET_KEY = "traco_last_wallet_id";
const LAST_METHOD_KEY = "traco_last_payment_method";

function readLocalPref(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function saveLocalPref(key: string, val: string): void {
  if (typeof window === "undefined" || !val) return;
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore storage quota errors
  }
}

function NewTransactionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const initialType =
    (searchParams.get("type") as TransactionType | null) ?? "expense";
  const initialContactId = searchParams.get("contactId") ?? "";

  const [type, setType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState("");
  const [sourceWalletId, setSourceWalletId] = useState(() =>
    readLocalPref(LAST_WALLET_KEY)
  );
  const [destWalletId, setDestWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [contactId, setContactId] = useState(initialContactId);
  const [newPersonName, setNewPersonName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    const saved = readLocalPref(LAST_METHOD_KEY);
    return (saved as PaymentMethod) || "gpay";
  });
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [dueAt, setDueAt] = useState("");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opId, setOpId] = useState(() => newOperationId());

  const { data: walletsData, isLoading: walletsLoading } = useQuery({
    queryKey: ["wallets"],
    queryFn: () => apiFetch<{ wallets: WalletWithBalance[] }>("/api/wallets"),
  });

  const { data: catsData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch<{ categories: CategoryRecord[] }>("/api/categories"),
  });

  const { data: contactsData } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => apiFetch<{ contacts: ContactSummary[] }>("/api/contacts"),
  });

  const wallets = useMemo(() => walletsData?.wallets ?? [], [walletsData]);
  const categories = useMemo(() => catsData?.categories ?? [], [catsData]);
  const contacts = useMemo(() => contactsData?.contacts ?? [], [contactsData]);

  const effectiveSourceWalletId = wallets.some(
    (w) => w.wallet_id === sourceWalletId
  )
    ? sourceWalletId
    : (wallets.find((w) => w.type === "bank") ?? wallets[0])?.wallet_id || "";

  const rawDestWalletId = wallets.some((w) => w.wallet_id === destWalletId)
    ? destWalletId
    : (wallets.find((w) => w.type === "cash") ?? wallets[wallets.length - 1])
        ?.wallet_id || "";

  const effectiveDestWalletId =
    type === "transfer" &&
    rawDestWalletId === effectiveSourceWalletId &&
    wallets.length > 1
      ? wallets.find((w) => w.wallet_id !== effectiveSourceWalletId)?.wallet_id ||
        rawDestWalletId
      : rawDestWalletId;

  const filteredCategories = categories.filter(
    (c) => c.type === (type === "income" ? "income" : "expense")
  );
  const effectiveCategoryId = filteredCategories.some(
    (c) => c.category_id === categoryId
  )
    ? categoryId
    : filteredCategories[0]?.category_id ?? "";

  const quickCategoryChips = filteredCategories.slice(0, 6);

  const needsSourceWallet =
    type === "expense" || type === "transfer" || type === "lend";
  const needsDestWallet =
    type === "income" || type === "transfer" || type === "borrow" || type === "refund";
  const needsCategory = type === "expense" || type === "income" || type === "refund";
  const needsPerson = type === "lend" || type === "borrow";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const amountPaise = parseInrToPaise(amount);
      if (amountPaise <= 0) throw new Error("Amount must be greater than zero");

      let resolvedContactId = contactId;
      if (needsPerson && resolvedContactId === "__new__") {
        if (!newPersonName.trim()) {
          throw new Error("Enter the person's name");
        }
        const created = await apiFetch<{ contact: { contact_id: string } }>(
          "/api/contacts",
          {
            method: "POST",
            body: JSON.stringify({
              operation_id: `${opId}_contact`,
              name: newPersonName.trim(),
              nickname: "",
              note: "",
            }),
          }
        );
        resolvedContactId = created.contact.contact_id;
      }

      if (needsPerson && !resolvedContactId) {
        throw new Error("Select or create a person");
      }

      const created = await apiFetch<{ transaction: TransactionRecord }>(
        "/api/transactions",
        {
          method: "POST",
          body: JSON.stringify({
            operation_id: opId,
            type,
            amount_paise: amountPaise,
            source_wallet_id: needsSourceWallet ? effectiveSourceWalletId : "",
            destination_wallet_id: needsDestWallet ? effectiveDestWalletId : "",
            category_id: needsCategory ? effectiveCategoryId : "",
            contact_id: needsPerson ? resolvedContactId : "",
            debt_id: "",
            payment_method: paymentMethod,
            merchant: merchant.trim(),
            note: note.trim(),
            occurred_at: istDatetimeLocalToUtcIso(occurredAtLocal),
            due_at: dueAt,
          }),
        }
      );

      if (needsSourceWallet && effectiveSourceWalletId) {
        saveLocalPref(LAST_WALLET_KEY, effectiveSourceWalletId);
      } else if (needsDestWallet && effectiveDestWalletId) {
        saveLocalPref(LAST_WALLET_KEY, effectiveDestWalletId);
      }
      saveLocalPref(LAST_METHOD_KEY, paymentMethod);

      const createdTxId = created.transaction.transaction_id;
      showToast("Transaction recorded", {
        tone: "success",
        durationMs: 10_000,
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await apiFetch(
                `/api/transactions/${createdTxId}?operation_id=${newOperationId()}`,
                { method: "DELETE" }
              );
              await queryClient.invalidateQueries();
              router.refresh();
              showToast("Transaction undone", "success");
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : "Could not undo transaction",
                "error"
              );
            }
          },
        },
      });
      await queryClient.invalidateQueries();
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save transaction");
      setSubmitting(false);
    }
  }

  if (walletsLoading) return <SkeletonCard className="h-80" />;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <header className="flex items-center gap-3">
        <Link
          href="/dashboard"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DDDDDD] bg-white active:scale-95"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">New transaction</h1>
          <p className="truncate text-xs text-[#737373]">
            Quick entry • Saves directly to your ledger
          </p>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-sm text-[#962F2F]"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Horizontal scrollable transaction type selector */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              ["expense", "Expense"],
              ["income", "Income"],
              ["transfer", "Transfer"],
              ["lend", "Lend"],
              ["borrow", "Borrow"],
              ["refund", "Refund"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setType(val);
                setOpId(newOperationId());
              }}
              className={`min-h-[44px] shrink-0 rounded-full px-4 text-xs font-medium transition-colors active:scale-95 ${
                type === val
                  ? "bg-[#202123] text-white"
                  : "border border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Large Mobile-First Amount Card */}
        <Card className="text-center">
          <FieldLabel htmlFor="tx-amount">Amount (INR)</FieldLabel>
          <div className="mt-1 flex items-center justify-center gap-1">
            <span className="text-2xl font-semibold text-[#737373]">₹</span>
            <input
              id="tx-amount"
              inputMode="decimal"
              autoFocus
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full max-w-[220px] bg-transparent text-center text-[36px] font-semibold tracking-tight text-[#171717] placeholder:text-[#CCCCCC] focus:outline-none tabular-nums"
              required
            />
          </div>
          <div className="mt-3 flex justify-center gap-2">
            {["50", "100", "200", "500"].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(preset)}
                className="min-h-[36px] rounded-full bg-[#F3F3F3] px-3 text-xs font-medium text-[#171717] active:scale-95"
              >
                ₹{preset}
              </button>
            ))}
          </div>
        </Card>

        {/* Frequently used categories as quick-tap chips */}
        {needsCategory && quickCategoryChips.length > 0 && (
          <Card className="space-y-3">
            <FieldLabel>Category</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {quickCategoryChips.map((cat) => (
                <button
                  key={cat.category_id}
                  type="button"
                  onClick={() => setCategoryId(cat.category_id)}
                  className={`min-h-[44px] rounded-full px-3.5 text-xs font-medium transition-colors active:scale-95 ${
                    effectiveCategoryId === cat.category_id
                      ? "bg-[#202123] text-white"
                      : "border border-[#DDDDDD] bg-[#FAFAFA] text-[#171717]"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            {filteredCategories.length > 6 && (
              <div>
                <FieldLabel htmlFor="tx-category">All categories</FieldLabel>
                <Select
                  id="tx-category"
                  value={effectiveCategoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {filteredCategories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </Card>
        )}

        {/* Wallets, Person & Payment Method */}
        <Card className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {needsSourceWallet && (
              <div>
                <FieldLabel htmlFor="tx-src-wallet">
                  {type === "transfer" ? "From wallet" : "Source wallet"}
                </FieldLabel>
                <Select
                  id="tx-src-wallet"
                  value={effectiveSourceWalletId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSourceWalletId(nextId);
                    const w = wallets.find((item) => item.wallet_id === nextId);
                    if (w?.type === "cash") setPaymentMethod("cash");
                  }}
                  required
                >
                  {wallets.map((w) => (
                    <option key={w.wallet_id} value={w.wallet_id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {needsDestWallet && (
              <div>
                <FieldLabel htmlFor="tx-dest-wallet">
                  {type === "transfer" ? "To wallet" : "Receiving wallet"}
                </FieldLabel>
                <Select
                  id="tx-dest-wallet"
                  value={effectiveDestWalletId}
                  onChange={(e) => setDestWalletId(e.target.value)}
                  required
                >
                  {wallets.map((w) => (
                    <option key={w.wallet_id} value={w.wallet_id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {needsPerson && (
              <div>
                <FieldLabel htmlFor="tx-person">Person</FieldLabel>
                <Select
                  id="tx-person"
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  required
                >
                  <option value="">Select a person...</option>
                  {contacts.map((c) => (
                    <option key={c.contact_id} value={c.contact_id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="__new__">+ Create new person</option>
                </Select>
              </div>
            )}

            <div>
              <FieldLabel htmlFor="tx-method">Payment method</FieldLabel>
              <Select
                id="tx-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                <option value="gpay">Google Pay</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>

          {needsPerson && contactId === "__new__" && (
            <div>
              <FieldLabel htmlFor="new-person-name">New person name</FieldLabel>
              <Input
                id="new-person-name"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                placeholder="e.g. Rohan"
                required
              />
            </div>
          )}

          <div>
            <FieldLabel htmlFor="tx-merchant">
              {needsPerson ? "Context (optional)" : "Merchant / description (optional)"}
            </FieldLabel>
            <Input
              id="tx-merchant"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g. Hostel Mess, Swiggy"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMoreOptions((p) => !p)}
            className="flex min-h-[44px] w-full items-center justify-between border-t border-[#EDEDED] pt-2 text-xs font-medium text-[#737373]"
          >
            <span>Date, due date &amp; note</span>
            {showMoreOptions ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showMoreOptions && (
            <div className="space-y-3 pt-1">
              <div>
                <FieldLabel htmlFor="tx-date">Date &amp; time (IST)</FieldLabel>
                <Input
                  id="tx-date"
                  type="datetime-local"
                  value={occurredAtLocal}
                  onChange={(e) => setOccurredAtLocal(e.target.value)}
                  required
                />
              </div>

              {needsPerson && (
                <div>
                  <FieldLabel htmlFor="tx-due">Due date (optional)</FieldLabel>
                  <Input
                    id="tx-due"
                    type="date"
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                  />
                </div>
              )}

              <div>
                <FieldLabel htmlFor="tx-note">Note (optional)</FieldLabel>
                <Input
                  id="tx-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional note"
                />
              </div>
            </div>
          )}
        </Card>

        {/* Persistent Sticky Save Action Bar */}
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 border-t border-[#DDDDDD]/80 bg-[#EDEDED]/95 px-4 py-2.5 backdrop-blur-xs sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-t-0 lg:bg-transparent lg:p-0">
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{submitting ? "Recording..." : "Confirm transaction"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function NewTransactionPage() {
  return (
    <Suspense fallback={<SkeletonCard className="h-80" />}>
      <NewTransactionContent />
    </Suspense>
  );
}
