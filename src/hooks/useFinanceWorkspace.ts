import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { isMock } from "../config";
import { getTransactions, ApiError } from "../lib/api";
import { createTransactionsCsv } from "../lib/csv";
import { copy } from "../lib/format";
import type {
  AccountSummary,
  AuthSession,
  PublicModel,
  ThemeMode,
  WorkspaceView,
} from "../lib/types";
import { useFinanceData } from "../components/FinanceData";
import type { ImportDraftController } from "./useImportDraft";

export type FinanceFiltersController = ReturnType<typeof useFinanceFilters>;

export interface WorkspaceControllerOptions {
  model: PublicModel;
  offline: boolean;
  session: AuthSession;
  filters: FinanceFiltersController;
  importDraft: ImportDraftController;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUnauthorized: (token: string) => void;
  onSignOut: () => void;
}

export function useFinanceWorkspace(options: WorkspaceControllerOptions) {
  const {
    model,
    offline,
    session,
    filters,
    importDraft,
    theme,
    onToggleTheme,
    onUnauthorized,
    onSignOut,
  } = options;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const wasOffline = useRef(offline);
  const tokenRef = useRef(session.token);
  useEffect(() => {
    tokenRef.current = session.token;
  }, [session.token]);

  const query = useFinanceData({
    model,
    token: session.token,
    days: filters.period.days,
    filters: {
      category: filters.category || undefined,
      accountId: filters.accountId || undefined,
      search: filters.search || undefined,
    },
    revision: filters.revision,
    onUnauthorized,
  });

  useEffect(
    () => refreshAfterReconnect(offline, wasOffline, filters.setRevision),
    [offline, filters.setRevision],
  );

  const exportCurrentTransactions = useTransactionExport({
    model,
    token: session.token,
    tokenRef,
    days: filters.period.days,
    category: filters.category,
    accountId: filters.accountId,
    accounts: query.snapshot?.accounts ?? [],
    setNotice,
    onUnauthorized,
  });

  const refresh = () => filters.setRevision((value) => value + 1);
  const toggleNavigation = () => setMobileOpen((open) => !open);
  const openImport = () => filters.setActiveView("import");

  return {
    model,
    me: session.me,
    token: session.token,
    importDraft,
    isMockMode: (isMock ? "mock" : "live") as "mock" | "live",
    offline,
    query,
    ...filters,
    theme,
    mobileOpen,
    setMobileOpen,
    toggleTheme: onToggleTheme,
    toggleNavigation,
    refresh,
    openImport,
    onUnauthorized,
    onSignOut,
    notice,
    exportCurrentTransactions,
    pageDescription: copy(model, `${filters.activeView}Description`),
  };
}

export function useFinanceFilters(model: PublicModel) {
  const defaultPeriod =
    model.periods.find(
      (period) => period.id === model.filters.defaultPeriodId,
    ) ?? model.periods[0];
  if (!defaultPeriod)
    throw new Error("The content model requires a reporting period.");
  const [activeView, setActiveView] = useState<WorkspaceView>("overview");
  const [periodId, setPeriodId] = useState(defaultPeriod.id);
  const [category, setCategory] = useState("");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const period =
    model.periods.find((item) => item.id === periodId) ?? defaultPeriod;
  const reset = () => {
    setActiveView("overview");
    setPeriodId(defaultPeriod.id);
    setCategory("");
    setAccountId("");
    setSearch("");
  };
  return {
    activeView,
    setActiveView,
    period,
    periodId,
    setPeriodId,
    category,
    setCategory,
    accountId,
    setAccountId,
    search,
    setSearch,
    revision,
    setRevision,
    reset,
  };
}

function refreshAfterReconnect(
  offline: boolean,
  previousOffline: MutableRefObject<boolean>,
  setRevision: Dispatch<SetStateAction<number>>,
) {
  if (previousOffline.current && !offline) {
    setRevision((value) => value + 1);
  }
  previousOffline.current = offline;
}

function useTransactionExport(options: {
  model: PublicModel;
  token: string;
  tokenRef: MutableRefObject<string | null>;
  days: number;
  category: string;
  accountId: string;
  accounts: AccountSummary[];
  setNotice: Dispatch<SetStateAction<string | null>>;
  onUnauthorized: (token: string) => void;
}) {
  const {
    model,
    token,
    tokenRef,
    days,
    category,
    accountId,
    accounts,
    setNotice,
    onUnauthorized,
  } = options;
  return async function exportCurrentTransactions() {
    try {
      const transactions = await getTransactions(model, token, {
        days,
        category: category || undefined,
        accountId: accountId || undefined,
        limit: 500,
      });
      if (tokenRef.current !== token) return;
      downloadTransactions(model, transactions, accounts);
      setNotice(copy(model, "exportReady"));
    } catch (error) {
      if (tokenRef.current !== token) return;
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized(token);
        return;
      }
      setNotice(
        error instanceof ApiError
          ? error.message
          : copy(model, "exportFailure"),
      );
    }
  };
}

function downloadTransactions(
  model: PublicModel,
  transactions: Parameters<typeof createTransactionsCsv>[1],
  accounts: AccountSummary[],
) {
  const csv = createTransactionsCsv(model, transactions, accounts);
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = model.csv.sampleFileName.replace(".csv", "-export.csv");
  anchor.click();
  URL.revokeObjectURL(url);
}

export function readThemePreference(model: PublicModel): ThemeMode {
  const preference = window.localStorage.getItem(model.app.themeStorageKey);
  return preference === "dark" || preference === "light"
    ? preference
    : model.app.defaultTheme;
}
