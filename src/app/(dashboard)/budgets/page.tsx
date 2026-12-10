"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus } from "lucide-react";
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { getIstMonthKey } from "@/lib/utils/dates";
import { formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import type { BudgetUtilization } from "@/domain/budgets/engine";
import type { CategoryRecord } from "@/types/domain";

interface BudgetsResponse {
  month: string;
  previous_month: string;
  previous_total_net_expense_paise: number;
  utilizations: {
    overall: BudgetUtilization | null;
    categories: BudgetUtilization[];
    total_net_expense_paise: number;
  };
  expense_categories: CategoryRecord[];
}

export default function BudgetsPage() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => getIstMonthKey(new Date()));
  const [categoryId, setCategoryId] = useState("overall");
  const [limit, setLimit] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newCatName, setNewCatName] = useState("");
  const [addingCat, setAddingCat] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["budgets", month],
    queryFn: () => apiFetch<BudgetsResponse>(`/api/budgets?month=${month}`),
  });

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch("/api/budgets", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          category_id: categoryId,
          month,
          limit_paise: parseInrToPaise(limit),
        }),
      });
      setLimit("");
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save budget");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setAddingCat(true);
    try {
      await apiFetch("/api/categories", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          name: newCatName.trim(),
          type: "expense",
          icon: "Tag",
          colour: "#202123",
        }),
      });
      setNewCatName("");
      await queryClient.invalidateQueries();
    } finally {
      setAddingCat(false);
    }
  }

  if (isLoading) return <SkeletonCard className="h-72" />;

  const u = data?.utilizations;
  const allItems = [
    ...(u?.overall ? [u.overall] : []),
    ...(u?.categories ?? []),
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Budgets</h1>
          <p className="text-xs text-[#737373]">
            Monthly overall and category spending limits. Transfers and debts never consume budgets.
          </p>
        </div>
        <input
          type="month"
          aria-label="Budget month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="min-h-[44px] rounded-full border border-[#DDDDDD] bg-white px-4 text-base sm:text-xs font-medium"
        />
      </header>

      {data && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-3.5 sm:p-5">
            <span className="text-[11px] sm:text-xs text-[#737373]">Net ({data.month})</span>
            <p className="mt-1 text-lg sm:text-2xl font-semibold tabular-nums">
              {formatPaiseToInr(data.utilizations.total_net_expense_paise)}
            </p>
          </Card>
          <Card className="p-3.5 sm:p-5">
            <span className="text-[11px] sm:text-xs text-[#737373]">
              Prev ({data.previous_month})
            </span>
            <p className="mt-1 text-lg sm:text-2xl font-semibold tabular-nums text-[#737373]">
              {formatPaiseToInr(data.previous_total_net_expense_paise)}
            </p>
          </Card>
        </div>
      )}

      <Card>
        <h2 className="text-base font-semibold">Set or update budget</h2>
        {error && <p className="mt-2 text-xs text-[#962F2F]">{error}</p>}
        <form onSubmit={handleSaveBudget} className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <FieldLabel>Scope / category</FieldLabel>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="overall">Overall monthly limit</option>
              {(data?.expense_categories ?? []).map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Monthly limit (₹)</FieldLabel>
            <Input
              inputMode="decimal"
              placeholder="e.g. 5000"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              required
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={saving}>
              <CheckCircle2 className="h-4 w-4" />
              <span>{saving ? "Saving..." : "Save budget"}</span>
            </Button>
          </div>
        </form>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Progress for {month}</h2>
        {allItems.length === 0 ? (
          <p className="text-sm text-[#737373]">No budgets configured for this month yet.</p>
        ) : (
          <div className="space-y-4">
            {allItems.map((b) => (
              <div key={b.budget_id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{b.category_name}</span>
                    <StatusPill
                      tone={
                        b.status === "exceeded"
                          ? "error"
                          : b.status === "warning"
                          ? "warning"
                          : "income"
                      }
                    >
                      {b.percent_used}%
                    </StatusPill>
                  </div>
                  <span className="text-xs text-[#737373] tabular-nums">
                    {formatPaiseToInr(b.spent_paise)} of {formatPaiseToInr(b.limit_paise)} •
                    Remaining:{" "}
                    <strong className="text-[#171717]">
                      {formatPaiseToInr(b.remaining_paise)}
                    </strong>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, b.percent_used)}%`,
                      backgroundColor:
                        b.status === "exceeded"
                          ? "#B84545"
                          : b.status === "warning"
                          ? "#DF9B52"
                          : "#202123",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-sm font-semibold">Custom expense category</h2>
        <form onSubmit={handleCreateCategory} className="mt-3 flex gap-2">
          <Input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="e.g. Hostel laundry"
          />
          <Button type="submit" variant="secondary" disabled={addingCat}>
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
