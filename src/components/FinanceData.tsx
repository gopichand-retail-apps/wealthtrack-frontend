import { useEffect, useState } from "react";
import {
  ApiError,
  getBills,
  getBudgets,
  getGoals,
  getHealth,
  getSummary,
  getTransactions,
} from "../lib/api";
import { copy } from "../lib/format";
import type {
  AccountSummary,
  Budget,
  FinanceSummary,
  Goal,
  PublicModel,
  RecurringBill,
  Transaction,
} from "../lib/types";

export interface FinanceSnapshot {
  summary: FinanceSummary;
  accounts: AccountSummary[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  bills: RecurringBill[];
}

export interface FinanceQueryResult {
  key: string;
  token: string;
  snapshot?: FinanceSnapshot;
  error?: string;
}

export interface FinanceDataOptions {
  model: PublicModel;
  token: string;
  days: number;
  filters: { category?: string; accountId?: string; search?: string };
  revision: number;
  onUnauthorized?: (token: string) => void;
}

export function useFinanceData(options: FinanceDataOptions) {
  const { model, token, days, filters, revision, onUnauthorized } = options;
  const filterKey = `${filters.category ?? ""}:${filters.accountId ?? ""}:${filters.search ?? ""}`;
  const requestKey = `${token}:${days}:${filterKey}:${revision}`;
  const [result, setResult] = useState<FinanceQueryResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const requestFilters = {
      days,
      category: filters.category,
      accountId: filters.accountId,
      search: filters.search,
    };
    void Promise.all([
      getHealth(model, controller.signal),
      getSummary(model, token, days, controller.signal),
      getTransactions(model, token, requestFilters, controller.signal),
      getBudgets(model, token, controller.signal),
      getGoals(model, token, controller.signal),
      getBills(model, token, controller.signal),
    ])
      .then(([, summary, transactions, budgets, goals, bills]) => {
        if (controller.signal.aborted) return;
        setResult({
          key: requestKey,
          token,
          snapshot: {
            summary,
            accounts: summary.accounts,
            transactions,
            budgets,
            goals,
            bills,
          },
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          onUnauthorized?.(token);
          return;
        }
        setResult({
          key: requestKey,
          token,
          error:
            error instanceof ApiError
              ? error.message
              : copy(model, "serviceUnavailable"),
        });
      });
    return () => controller.abort();
  }, [
    model,
    token,
    days,
    filters.category,
    filters.accountId,
    filters.search,
    revision,
    requestKey,
    onUnauthorized,
  ]);

  const isCurrent = result?.key === requestKey;
  const sameSession = result?.token === token;
  return {
    snapshot: sameSession ? (result?.snapshot ?? null) : null,
    error: isCurrent ? (result?.error ?? null) : null,
    loading: !isCurrent,
  };
}
