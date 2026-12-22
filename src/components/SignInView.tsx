import { Moon, RefreshCw, ShieldCheck, Sun, Wallet } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "../lib/api";
import { copy, nestedCopy } from "../lib/format";
import type { ProfileSummary, PublicModel, ThemeMode } from "../lib/types";

interface SignInViewProps {
  model: PublicModel;
  profiles: ProfileSummary[];
  loading: boolean;
  loadError: string | null;
  notice: string | null;
  fallbackBanner?: ReactNode;
  theme: ThemeMode;
  isMockMode: "mock" | "live";
  onToggleTheme: () => void;
  onRetryProfiles: () => void;
  onSignIn: (profileId: string, passphrase: string) => Promise<void>;
}

export function SignInView(props: SignInViewProps) {
  const [selectedId, setSelectedId] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeProfileId =
    props.profiles.find((p) => p.id === selectedId)?.id ??
    props.profiles[0]?.id ??
    "";
  const ThemeIcon = props.theme === "light" ? Moon : Sun;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeProfileId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await props.onSignIn(activeProfileId, passphrase);
      setPassphrase("");
    } catch (signInError) {
      setError(
        signInError instanceof ApiError
          ? signInError.message
          : copy(props.model, "serviceUnavailable"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="finance-shell sign-in-shell"
      data-theme={props.theme}
      data-mode={props.isMockMode}
    >
      <main className="sign-in-main">
        <div className="sign-in-header">
          <span className="sign-in-brand">
            <span className="finance-brand-mark">
              <Wallet size={19} aria-hidden="true" />
            </span>
            <span>{props.model.app.name}</span>
          </span>
          <button
            className="icon-button"
            type="button"
            aria-label={copy(props.model, "themeToggle")}
            onClick={props.onToggleTheme}
          >
            <ThemeIcon size={17} />
          </button>
        </div>
        {props.fallbackBanner}
        <section className="panel sign-in-card" aria-labelledby="signin-title">
          <span className="section-kicker">
            <ShieldCheck size={14} aria-hidden="true" />{" "}
            {copy(props.model, "workspace")}
          </span>
          <SignInBody
            model={props.model}
            profiles={props.profiles}
            loading={props.loading}
            loadError={props.loadError}
            notice={props.notice}
            error={error}
            busy={busy}
            activeProfileId={activeProfileId}
            passphrase={passphrase}
            onSelectProfile={setSelectedId}
            onPassphraseChange={setPassphrase}
            onRetry={props.onRetryProfiles}
            onSubmit={submit}
          />
        </section>
      </main>
    </div>
  );
}

interface SignInBodyProps {
  model: PublicModel;
  profiles: ProfileSummary[];
  loading: boolean;
  loadError: string | null;
  notice: string | null;
  error: string | null;
  busy: boolean;
  activeProfileId: string;
  passphrase: string;
  onSelectProfile: (id: string) => void;
  onPassphraseChange: (value: string) => void;
  onRetry: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

function SignInBody(props: SignInBodyProps) {
  if (props.loading) {
    return (
      <div className="loading-state" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        {copy(props.model, "loading")}
      </div>
    );
  }
  if (props.loadError) {
    return (
      <div className="error-panel" role="alert">
        <h1 id="signin-title">{copy(props.model, "signInTitle")}</h1>
        <p>{props.loadError}</p>
        <button
          className="button button-secondary"
          type="button"
          onClick={props.onRetry}
        >
          <RefreshCw size={14} aria-hidden="true" />
          {copy(props.model, "retry")}
        </button>
      </div>
    );
  }
  if (props.profiles.length === 0) {
    return (
      <div className="no-profiles-state" role="status">
        <h1 id="signin-title">{copy(props.model, "noProfilesTitle")}</h1>
        <p>{copy(props.model, "noProfilesDescription")}</p>
        <code className="command-hint">
          {copy(props.model, "noProfilesCommand")}
        </code>
        <div>
          <button
            className="button button-secondary"
            type="button"
            onClick={props.onRetry}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {copy(props.model, "retry")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <h1 id="signin-title">{copy(props.model, "signInTitle")}</h1>
      <p className="sign-in-intro">{copy(props.model, "signInDescription")}</p>
      {props.notice ? (
        <p className="inline-error" role="alert">
          {props.notice}
        </p>
      ) : null}
      <form className="sign-in-form" onSubmit={props.onSubmit}>
        <label htmlFor="signin-profile">
          <span>{copy(props.model, "profileLabel")}</span>
          <select
            id="signin-profile"
            value={props.activeProfileId}
            onChange={(event) => props.onSelectProfile(event.target.value)}
            disabled={props.busy}
          >
            {props.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.householdName} · {profile.displayName} (
                {nestedCopy(props.model, "roleLabels", profile.role)})
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="signin-passphrase">
          <span>{copy(props.model, "passphraseLabel")}</span>
          <input
            id="signin-passphrase"
            type="password"
            autoComplete="current-password"
            value={props.passphrase}
            onChange={(event) => props.onPassphraseChange(event.target.value)}
            disabled={props.busy}
            required
          />
        </label>
        {props.error ? (
          <p className="inline-error" role="alert">
            {props.error}
          </p>
        ) : null}
        <button
          className="button button-primary"
          type="submit"
          disabled={props.busy || !props.activeProfileId}
        >
          {copy(props.model, props.busy ? "signingIn" : "signInButton")}
        </button>
      </form>
      <p className="sign-in-boundary">
        {copy(props.model, "securityDescription")}
      </p>
    </>
  );
}
