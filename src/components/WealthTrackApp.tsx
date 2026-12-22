import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RefreshCw } from "lucide-react";
import bundledModelEnvelope from "../../public/wealthtrack-model.json";
import { isMock } from "../config";
import {
  readThemePreference,
  useFinanceFilters,
} from "../hooks/useFinanceWorkspace";
import { useImportDraft } from "../hooks/useImportDraft";
import {
  ApiError,
  createSession,
  deleteSession,
  getMe,
  getProfiles,
  loadModel,
  parsePublicModel,
} from "../lib/api";
import { copy } from "../lib/format";
import type {
  AuthSession,
  ProfileSummary,
  PublicModel,
  ThemeMode,
} from "../lib/types";
import { FinanceWorkspace } from "./FinanceWorkspace";
import { SignInView } from "./SignInView";

export function WealthTrackApp() {
  const [modelState, setModelState] = useState<{
    model: PublicModel | null;
    usingFallback: boolean;
    retrying: boolean;
  }>({ model: null, usingFallback: false, retrying: false });
  const [modelAttempt, setModelAttempt] = useState(0);
  const [offline, setOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const updateOffline = () => setOffline(!navigator.onLine);
    window.addEventListener("online", updateOffline);
    window.addEventListener("offline", updateOffline);
    return () => {
      window.removeEventListener("online", updateOffline);
      window.removeEventListener("offline", updateOffline);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadModel(controller.signal)
      .then((loadedModel) => {
        updateDocumentMetadata(loadedModel);
        setModelState({
          model: loadedModel,
          usingFallback: false,
          retrying: false,
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        const fallbackModel = parsePublicModel(bundledModelEnvelope);
        updateDocumentMetadata(fallbackModel);
        setModelState({
          model: fallbackModel,
          usingFallback: true,
          retrying: false,
        });
      });
    return () => controller.abort();
  }, [modelAttempt]);

  if (!modelState.model) {
    return (
      <main className="boot-state" role="status">
        <span className="loading-spinner" aria-hidden="true" />
      </main>
    );
  }

  const fallbackBanner = modelState.usingFallback ? (
    <div className="offline-notice model-fallback-banner" role="status">
      <span>{copy(modelState.model, "modelFallbackNotice")}</span>
      <button
        className="button button-secondary"
        type="button"
        disabled={modelState.retrying}
        onClick={() => {
          setModelState((current) => ({ ...current, retrying: true }));
          setModelAttempt((value) => value + 1);
        }}
      >
        <RefreshCw size={14} aria-hidden="true" />
        {copy(modelState.model, "modelFallbackRetry")}
      </button>
    </div>
  ) : null;

  return (
    <WealthTrackSessionHost
      model={modelState.model}
      offline={offline}
      fallbackBanner={fallbackBanner}
    />
  );
}

function WealthTrackSessionHost({
  model,
  offline,
  fallbackBanner,
}: {
  model: PublicModel;
  offline: boolean;
  fallbackBanner?: ReactNode;
}) {
  const filters = useFinanceFilters(model);
  const importDraft = useImportDraft();
  const [theme, setTheme] = useState<ThemeMode>(() =>
    readThemePreference(model),
  );
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [profilesEpoch, setProfilesEpoch] = useState(0);

  const sessionTokenRef = useRef<string | null>(null);
  const lastHouseholdRef = useRef<string | null>(null);

  useEffect(() => {
    window.localStorage.setItem(model.app.themeStorageKey, theme);
  }, [model.app.themeStorageKey, theme]);

  useEffect(() => {
    if (session) return;
    const controller = new AbortController();
    setProfilesLoading(true);
    setProfilesError(null);
    void getProfiles(model, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setProfiles(loaded);
        setProfilesLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setProfilesError(
          error instanceof ApiError
            ? error.message
            : copy(model, "serviceUnavailable"),
        );
        setProfilesLoading(false);
      });
    return () => controller.abort();
  }, [model, session, profilesEpoch]);

  const toggleTheme = useCallback(
    () => setTheme((value) => (value === "light" ? "dark" : "light")),
    [],
  );

  const handleUnauthorized = useCallback(
    (originToken: string) => {
      if (sessionTokenRef.current !== originToken) return;
      sessionTokenRef.current = null;
      setSession(null);
      setSessionNotice(copy(model, "sessionCleared"));
    },
    [model],
  );

  const handleSignIn = useCallback(
    async (profileId: string, passphrase: string) => {
      const created = await createSession(model, { profileId, passphrase });
      const me = await getMe(model, created.token);
      if (
        lastHouseholdRef.current &&
        lastHouseholdRef.current !== me.householdId
      ) {
        filters.setAccountId("");
      }
      lastHouseholdRef.current = me.householdId;
      sessionTokenRef.current = created.token;
      setSessionNotice(null);
      setSession({ token: created.token, me });
    },
    [model, filters],
  );

  const handleSignOut = useCallback(() => {
    const activeToken = sessionTokenRef.current;
    sessionTokenRef.current = null;
    lastHouseholdRef.current = null;
    importDraft.discardAll();
    filters.reset();
    setSessionNotice(null);
    setSession(null);
    if (activeToken) {
      void deleteSession(model, activeToken).catch(() => {});
    }
  }, [model, importDraft, filters]);

  if (!session) {
    return (
      <SignInView
        model={model}
        profiles={profiles}
        loading={profilesLoading}
        loadError={profilesError}
        notice={sessionNotice}
        fallbackBanner={fallbackBanner}
        theme={theme}
        isMockMode={isMock ? "mock" : "live"}
        onToggleTheme={toggleTheme}
        onRetryProfiles={() => setProfilesEpoch((value) => value + 1)}
        onSignIn={handleSignIn}
      />
    );
  }

  return (
    <FinanceWorkspace
      model={model}
      offline={offline}
      session={session}
      filters={filters}
      importDraft={importDraft}
      fallbackBanner={fallbackBanner}
      theme={theme}
      onToggleTheme={toggleTheme}
      onUnauthorized={handleUnauthorized}
      onSignOut={handleSignOut}
    />
  );
}

function updateDocumentMetadata(model: PublicModel) {
  document.title = `${model.app.name} | ${model.app.descriptor}`;
  document.documentElement.lang = model.app.locale.split("-")[0];
  let description = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]',
  );
  if (!description) {
    description = document.createElement("meta");
    description.name = "description";
    document.head.append(description);
  }
  description.content = model.app.description;
}
