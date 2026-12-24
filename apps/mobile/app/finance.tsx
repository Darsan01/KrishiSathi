import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import type { Farm } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Notice,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

/**
 * Farm finance records (Phase 5).
 * GET /finance, GET /finance/summary and POST /finance via api.raw
 * (packages/ is owned by the web agent; the backend lands in parallel).
 * Payloads are normalised defensively: bare arrays or wrapped lists, and
 * common field aliases for type/amount/date. Only existing i18n keys are
 * used — income/expense are shown with + / − signs because no dedicated
 * finance keys exist yet (parent/web agent may add finance.* keys later).
 */
interface FinanceEntry {
  id?: string;
  type?: string;
  kind?: string;
  entry_type?: string;
  category?: string;
  amount?: number | string;
  description?: string;
  note?: string;
  notes?: string;
  date?: string;
  transaction_date?: string;
  created_at?: string;
  farm_id?: string;
  currency?: string;
}

interface FinanceSummary {
  income: number;
  expense: number;
  balance: number;
  currency?: string;
}

function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of keys) if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

function entryKind(entry: FinanceEntry): "income" | "expense" {
  const raw = String(entry.type ?? entry.kind ?? entry.entry_type ?? "").toLowerCase();
  if (raw.includes("expense") || raw.includes("cost") || raw === "out" || raw === "debit") {
    return "expense";
  }
  return "income";
}

function entryAmount(entry: FinanceEntry): number {
  const value = Number(entry.amount ?? 0);
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

function summaryFromEntries(entries: FinanceEntry[]): FinanceSummary {
  const income = entries
    .filter((entry) => entryKind(entry) === "income")
    .reduce((sum, entry) => sum + entryAmount(entry), 0);
  const expense = entries
    .filter((entry) => entryKind(entry) === "expense")
    .reduce((sum, entry) => sum + entryAmount(entry), 0);
  return { income, expense, balance: income - expense };
}

function asSummary(data: unknown, fallback: FinanceSummary): FinanceSummary {
  if (!data || typeof data !== "object") return fallback;
  const root = data as Record<string, unknown>;
  const source =
    root.summary && typeof root.summary === "object" && !Array.isArray(root.summary)
      ? (root.summary as Record<string, unknown>)
      : root;
  const pick = (...keys: string[]): number | undefined => {
    for (const key of keys) {
      const value = Number(source[key]);
      if (source[key] != null && Number.isFinite(value)) return value;
    }
    return undefined;
  };
  const income = pick("total_income", "income", "income_total", "revenue");
  const expense = pick("total_expense", "expense", "expenses", "expense_total", "costs");
  const balance = pick("balance", "net", "net_balance", "profit");
  if (income == null && expense == null && balance == null) return fallback;
  const resolvedIncome = income ?? fallback.income;
  const resolvedExpense = expense ?? fallback.expense;
  return {
    income: resolvedIncome,
    expense: resolvedExpense,
    balance: balance ?? resolvedIncome - resolvedExpense,
    currency: typeof source.currency === "string" ? source.currency : undefined,
  };
}

function formatAmount(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export default function FinanceScreen() {
  const { t, api } = useApp();
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<FinanceSummary>({ income: 0, expense: 0, balance: 0 });
  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [kind, setKind] = useState<"income" | "expense">("income");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [entryRows, summaryRows, farmRows] = await Promise.all([
        api.raw<unknown>("/finance"),
        api.raw<unknown>("/finance/summary").catch(() => null),
        api.listFarms().catch(() => [] as Farm[]),
      ]);
      const list = asArray<FinanceEntry>(entryRows, [
        "transactions",
        "entries",
        "records",
        "items",
        "finance",
      ]);
      setEntries(list);
      setSummary(asSummary(summaryRows, summaryFromEntries(list)));
      setFarms(farmRows);
      setFarmId((current) => current ?? farmRows[0]?.id ?? null);
    } catch {
      setError(t("common.api_unreachable"));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const currency = useMemo(
    () => summary.currency ?? entries.find((entry) => entry.currency)?.currency,
    [entries, summary.currency],
  );

  async function addEntry() {
    const value = Number(amount);
    if (!category.trim()) {
      setError(t("common.required"));
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("common.invalid_number"));
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const note = description.trim() || undefined;
      await api.raw("/finance", {
        method: "POST",
        body: JSON.stringify({
          type: kind,
          kind,
          entry_type: kind,
          category: category.trim(),
          amount: value,
          description: note,
          note,
          notes: note,
          date: date.trim() || undefined,
          transaction_date: date.trim() || undefined,
          farm_id: farmId ?? undefined,
        }),
      });
      setCategory("");
      setAmount("");
      setDescription("");
      setMessage(t("common.success_saved"));
      await load();
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t("analytics.summary")} refreshing={loading} onRefresh={load}>
      {message ? <Notice message={message} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {loading && entries.length === 0 ? <Loading /> : null}

      <Card>
        <SectionTitle>{t("analytics.summary")}</SectionTitle>
        <ChipRow>
          <Chip
            label={`+ ${formatAmount(summary.income)}${currency ? ` ${currency}` : ""}`}
            tone="primary"
          />
          <Chip
            label={`− ${formatAmount(summary.expense)}${currency ? ` ${currency}` : ""}`}
            tone="danger"
          />
          <Chip
            label={`${t("marketplace.total")}: ${formatAmount(summary.balance)}${
              currency ? ` ${currency}` : ""
            }`}
            tone={summary.balance < 0 ? "danger" : "accent"}
          />
        </ChipRow>
      </Card>

      <Card>
        <SectionTitle>{t("common.add")}</SectionTitle>
        <ChipRow>
          <Chip label="+" selected={kind === "income"} onPress={() => setKind("income")} />
          <Chip label="−" selected={kind === "expense"} onPress={() => setKind("expense")} />
        </ChipRow>
        {farms.length > 0 ? (
          <>
            <Body muted>{t("farm.select_farm")}</Body>
            <ChipRow>
              {farms.map((farm) => (
                <Chip
                  key={farm.id}
                  label={farm.name}
                  selected={farmId === farm.id}
                  onPress={() => setFarmId(farm.id)}
                />
              ))}
            </ChipRow>
          </>
        ) : null}
        <Field
          label={t("marketplace.category")}
          value={category}
          onChangeText={setCategory}
        />
        <Field
          label={t("marketplace.price")}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0"
        />
        <Field
          label={t("common.description")}
          value={description}
          onChangeText={setDescription}
        />
        <Field
          label={t("common.date")}
          value={date}
          onChangeText={setDate}
          placeholder="2026-12-31"
        />
        <PrimaryButton label={t("common.add")} onPress={addEntry} busy={busy} />
      </Card>

      <SectionTitle>{t("common.view")}</SectionTitle>
      {!loading && entries.length === 0 ? <Empty message={t("common.empty")} /> : null}
      {entries.map((entry, index) => {
        const entryType = entryKind(entry);
        const when = entry.transaction_date ?? entry.date ?? entry.created_at;
        return (
          <Card key={entry.id ?? index}>
            <Body>{entry.category ?? entry.description ?? entry.note ?? entry.notes ?? ""}</Body>
            {entry.description && entry.category ? <Body muted>{entry.description}</Body> : null}
            <ChipRow>
              <Chip
                label={`${entryType === "income" ? "+" : "−"} ${formatAmount(entryAmount(entry))}${
                  entry.currency ? ` ${entry.currency}` : ""
                }`}
                tone={entryType === "income" ? "primary" : "danger"}
              />
              {when ? (
                <Chip
                  label={`${t("common.date")}: ${
                    when.length > 10 ? new Date(when).toLocaleDateString() : when
                  }`}
                />
              ) : null}
            </ChipRow>
          </Card>
        );
      })}
      <SoftButton label={t("common.refresh")} onPress={load} />
    </Screen>
  );
}
