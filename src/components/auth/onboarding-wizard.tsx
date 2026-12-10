"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, ArrowRight, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, Card, FieldLabel, Input, Select } from "@/components/ui/primitives";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { istDatetimeLocalToUtcIso, toIstDatetimeLocalValue } from "@/lib/utils/dates";
import { parseInrToPaise } from "@/lib/utils/money";

interface BankInput {
  name: string;
  type: "bank" | "savings" | "upi_lite" | "custom";
  bank_name: string;
  masked_identifier: string;
  opening_balance: string;
}

interface ExistingDebtInput {
  person_name: string;
  direction: "lent" | "borrowed";
  amount: string;
  note: string;
}

export function OnboardingWizard({
  defaultName,
  email,
}: {
  defaultName: string;
  email: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(defaultName);
  const [openingAtLocal, setOpeningAtLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [cashName, setCashName] = useState("Cash in hand");
  const [cashBalance, setCashBalance] = useState("500");

  const [bankWallets, setBankWallets] = useState<BankInput[]>([
    {
      name: "Primary Bank",
      type: "bank",
      bank_name: "SBI",
      masked_identifier: "",
      opening_balance: "2500",
    },
  ]);

  const [monthlyBudget, setMonthlyBudget] = useState("5000");
  const [existingDebts, setExistingDebts] = useState<ExistingDebtInput[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opId] = useState(() => newOperationId());

  function addBankRow() {
    setBankWallets((prev) => [
      ...prev,
      {
        name: "Savings Account",
        type: "savings",
        bank_name: "",
        masked_identifier: "",
        opening_balance: "0",
      },
    ]);
  }

  function removeBankRow(idx: number) {
    if (bankWallets.length <= 1) return;
    setBankWallets((prev) => prev.filter((_, i) => i !== idx));
  }

  function addDebtRow() {
    setExistingDebts((prev) => [
      ...prev,
      { person_name: "", direction: "lent", amount: "", note: "" },
    ]);
  }

  async function handleFinish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const cashPaise = parseInrToPaise(cashBalance || "0");
      if (cashPaise < 0) throw new Error("Cash wallet opening balance cannot be negative.");

      const banksPayload = bankWallets.map((bw) => ({
        name: bw.name.trim() || "Bank Account",
        type: bw.type,
        bank_name: bw.bank_name.trim(),
        masked_identifier: bw.masked_identifier.trim(),
        opening_balance_paise: parseInrToPaise(bw.opening_balance || "0"),
      }));

      const budgetPaise = monthlyBudget.trim()
        ? parseInrToPaise(monthlyBudget)
        : undefined;

      const debtsPayload = existingDebts
        .filter((d) => d.person_name.trim() && d.amount.trim())
        .map((d) => ({
          person_name: d.person_name.trim(),
          direction: d.direction,
          amount_paise: parseInrToPaise(d.amount),
          note: d.note.trim(),
        }));

      await apiFetch("/api/onboarding", {
        method: "POST",
        body: JSON.stringify({
          operation_id: opId,
          display_name: displayName.trim(),
          opening_balance_at: istDatetimeLocalToUtcIso(openingAtLocal),
          cash_wallet_name: cashName.trim() || "Cash in hand",
          cash_opening_balance_paise: cashPaise,
          bank_wallets: banksPayload,
          monthly_budget_paise: budgetPaise,
          existing_debts: debtsPayload,
        }),
      });

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish setup");
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4">
        <BrandLogo variant="light" size="sm" priority />
      </div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-[#737373]">ACCOUNT SETUP • {email}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#171717]">
            Set up your personal ledger
          </h1>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full border border-[#DDDDDD] bg-white px-3.5 py-1.5 text-xs font-medium tabular-nums">
          Step {step} of 3
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-sm text-[#962F2F]"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleFinish}>
        {step === 1 && (
          <Card className="space-y-5 p-6">
            <div>
              <h2 className="text-lg font-semibold">Profile & starting date</h2>
              <p className="mt-1 text-xs text-[#737373]">
                Your opening balances represent the exact money you hold at this starting time.
                Older imported transactions won&apos;t double-count against this balance.
              </p>
            </div>

            <div>
              <FieldLabel htmlFor="onboard-name">Display name</FieldLabel>
              <Input
                id="onboard-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aarav"
                required
              />
            </div>

            <div>
              <FieldLabel htmlFor="onboard-start">
                Balance start date &amp; time (IST)
              </FieldLabel>
              <Input
                id="onboard-start"
                type="datetime-local"
                value={openingAtLocal}
                onChange={(e) => setOpeningAtLocal(e.target.value)}
                required
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                onClick={() => {
                  if (!displayName.trim()) {
                    setError("Please enter your display name");
                    return;
                  }
                  setError(null);
                  setStep(2);
                }}
              >
                <span>Continue to wallets</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="space-y-5 p-6">
            <div>
              <h2 className="text-lg font-semibold">Cash &amp; bank wallets</h2>
              <p className="mt-1 text-xs text-[#737373]">
                Keep cash in hand separate from your bank accounts. Never enter full account numbers or passwords.
              </p>
            </div>

            <div className="rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4 space-y-3">
              <span className="block text-xs font-semibold text-[#171717]">
                Cash wallet
              </span>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="cash-name">Wallet name</FieldLabel>
                  <Input
                    id="cash-name"
                    value={cashName}
                    onChange={(e) => setCashName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="cash-bal">Opening cash (₹)</FieldLabel>
                  <Input
                    id="cash-bal"
                    inputMode="decimal"
                    value={cashBalance}
                    onChange={(e) => setCashBalance(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#171717]">
                  Bank &amp; digital wallets
                </span>
                <Button type="button" variant="secondary" size="sm" onClick={addBankRow}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add wallet</span>
                </Button>
              </div>

              {bankWallets.map((bw, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[#DDDDDD] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#737373]">
                      Wallet #{idx + 1}
                    </span>
                    {bankWallets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeBankRow(idx)}
                        className="text-xs text-[#962F2F] hover:underline flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <FieldLabel>Wallet name</FieldLabel>
                      <Input
                        value={bw.name}
                        onChange={(e) =>
                          setBankWallets((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        required
                      />
                    </div>
                    <div>
                      <FieldLabel>Type</FieldLabel>
                      <Select
                        value={bw.type}
                        onChange={(e) =>
                          setBankWallets((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, type: e.target.value as BankInput["type"] }
                                : item
                            )
                          )
                        }
                      >
                        <option value="bank">Bank account</option>
                        <option value="savings">Savings account</option>
                        <option value="upi_lite">UPI Lite wallet</option>
                        <option value="custom">Custom wallet</option>
                      </Select>
                    </div>
                    <div>
                      <FieldLabel>Bank name (optional)</FieldLabel>
                      <Input
                        value={bw.bank_name}
                        placeholder="e.g. SBI, HDFC"
                        onChange={(e) =>
                          setBankWallets((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, bank_name: e.target.value } : item
                            )
                          )
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Opening balance (₹)</FieldLabel>
                      <Input
                        inputMode="decimal"
                        value={bw.opening_balance}
                        onChange={(e) =>
                          setBankWallets((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, opening_balance: e.target.value } : item
                            )
                          )
                        }
                        required
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button type="button" onClick={() => setStep(3)}>
                <span>Budget &amp; debts</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {step === 3 && (
          <Card className="space-y-5 p-6">
            <div>
              <h2 className="text-lg font-semibold">Monthly budget &amp; existing debts</h2>
              <p className="mt-1 text-xs text-[#737373]">
                Optional. Existing debts recorded here track who owes whom without altering your
                opening wallet balances.
              </p>
            </div>

            <div>
              <FieldLabel htmlFor="monthly-budget">
                Monthly spending budget (₹, optional)
              </FieldLabel>
              <Input
                id="monthly-budget"
                inputMode="decimal"
                placeholder="e.g. 5000"
                value={monthlyBudget}
                onChange={(e) => setMonthlyBudget(e.target.value)}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#171717]">
                  Existing borrowing or lending (optional)
                </span>
                <Button type="button" variant="secondary" size="sm" onClick={addDebtRow}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add entry</span>
                </Button>
              </div>

              {existingDebts.map((debt, idx) => (
                <div
                  key={idx}
                  className="grid gap-3 rounded-2xl border border-[#DDDDDD] p-3.5 sm:grid-cols-3"
                >
                  <Input
                    placeholder="Friend's name"
                    value={debt.person_name}
                    onChange={(e) =>
                      setExistingDebts((prev) =>
                        prev.map((d, i) =>
                          i === idx ? { ...d, person_name: e.target.value } : d
                        )
                      )
                    }
                  />
                  <Select
                    value={debt.direction}
                    onChange={(e) =>
                      setExistingDebts((prev) =>
                        prev.map((d, i) =>
                          i === idx
                            ? { ...d, direction: e.target.value as "lent" | "borrowed" }
                            : d
                        )
                      )
                    }
                  >
                    <option value="lent">They owe me (Lent)</option>
                    <option value="borrowed">I owe them (Borrowed)</option>
                  </Select>
                  <div className="flex gap-2">
                    <Input
                      inputMode="decimal"
                      placeholder="Amount ₹"
                      value={debt.amount}
                      onChange={(e) =>
                        setExistingDebts((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, amount: e.target.value } : d
                          )
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setExistingDebts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove debt entry"
                    >
                      <Trash2 className="h-4 w-4 text-[#962F2F]" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button type="submit" disabled={submitting}>
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? "Creating ledger..." : "Finish setup"}</span>
              </Button>
            </div>
          </Card>
        )}
      </form>
    </div>
  );
}
