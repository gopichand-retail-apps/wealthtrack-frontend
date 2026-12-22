import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  importResult,
  installApiFetch,
  jsonResponse,
  meSubject,
  model,
  profiles,
  responseForPath,
  sessionResult,
} from "../../tests/wealthtrack-fixtures";
import {
  commitKeys,
  csvFile,
  getCsvInput,
} from "../../tests/import-workflow-helpers";
import { WealthTrackApp } from "./WealthTrackApp";

async function signInWithPassphrase(
  user: ReturnType<typeof userEvent.setup>,
  profileId = "a-owner",
) {
  await screen.findByRole("heading", {
    name: model.copy.signInTitle,
    level: 1,
  });
  await user.selectOptions(
    screen.getByLabelText(model.copy.profileLabel),
    profileId,
  );
  await user.type(
    screen.getByLabelText(model.copy.passphraseLabel),
    "synthetic-passphrase",
  );
  await user.click(
    screen.getByRole("button", { name: model.copy.signInButton }),
  );
  await screen.findByRole("heading", { level: 1 });
}

describe("WT-01 household sign-in, session expiry, and isolation", () => {
  it("shows no profiles configured state when no demo profiles exist", async () => {
    installApiFetch({
      "/api/v1/profiles": () => jsonResponse({ data: [] }),
    });
    render(<WealthTrackApp />);

    expect(
      await screen.findByRole("heading", { name: model.copy.noProfilesTitle }),
    ).toBeVisible();
    expect(screen.getByText(model.copy.noProfilesCommand)).toBeVisible();
  });

  it("keeps tokens in memory only so a reload returns to sign-in", async () => {
    const user = userEvent.setup();
    installApiFetch();
    const first = render(<WealthTrackApp />);
    await signInWithPassphrase(user);
    expect(screen.getByLabelText(model.copy.signedInAs)).toHaveTextContent(
      meSubject.displayName,
    );
    expect(window.localStorage.getItem("wealthtrack-token")).toBeNull();
    expect(window.sessionStorage.length).toBe(0);

    first.unmount();
    render(<WealthTrackApp />);
    expect(
      await screen.findByRole("heading", { name: model.copy.signInTitle }),
    ).toBeVisible();
  });

  it("returns to sign-in on 401 with filters and import preview text preserved", async () => {
    const user = userEvent.setup();
    let failWith401 = false;
    installApiFetch({
      "/api/v1/summary": () =>
        failWith401
          ? jsonResponse({ error: { code: "UNAUTHORIZED" } }, 401)
          : responseForPath("/api/v1/summary"),
    });
    render(<WealthTrackApp />);
    await signInWithPassphrase(user);

    await user.selectOptions(
      screen.getByRole("combobox", { name: model.copy.filterCategory }),
      "groceries",
    );
    await user.click(screen.getByRole("button", { name: model.copy.import }));
    await user.upload(getCsvInput(), csvFile("date,row"));
    await user.click(
      screen.getByRole("button", { name: model.copy.previewImport }),
    );
    await screen.findByText(model.copy.previewSuccess);

    failWith401 = true;
    await user.click(
      screen.getByRole("button", { name: model.copy.refreshData }),
    );
    await screen.findByRole("heading", { name: model.copy.signInTitle });
    expect(screen.getByText(model.copy.sessionCleared)).toBeVisible();

    failWith401 = false;
    await signInWithPassphrase(user);
    expect(
      screen.getByRole("combobox", { name: model.copy.filterCategory }),
    ).toHaveValue("groceries");
    expect(
      screen.getByText(`${model.copy.selectedFile}: transactions.csv`),
    ).toBeVisible();
    expect(screen.getByText(model.copy.previewSuccess)).toBeVisible();
  });

  it("discards pending import keys when signing out", async () => {
    const user = userEvent.setup();
    let failFirstCommit = true;
    const fetchMock = installApiFetch({
      "/api/v1/imports": () =>
        failFirstCommit
          ? Promise.reject(new TypeError("network drop"))
          : jsonResponse({ data: importResult }, 201),
    });
    render(<WealthTrackApp />);
    await signInWithPassphrase(user);

    await user.click(screen.getByRole("button", { name: model.copy.import }));
    await user.upload(getCsvInput(), csvFile("csv-body"));
    await user.click(
      screen.getByRole("button", { name: model.copy.previewImport }),
    );
    await screen.findByText(model.copy.previewSuccess);
    await user.click(
      screen.getByRole("button", { name: model.copy.confirmImport }),
    );
    await screen.findByRole("heading", {
      name: model.copy.importAwaitingTitle,
    });

    await user.click(screen.getByRole("button", { name: model.copy.signOut }));
    await screen.findByRole("heading", { name: model.copy.signInTitle });

    failFirstCommit = false;
    await signInWithPassphrase(user);
    await user.click(screen.getByRole("button", { name: model.copy.import }));
    await user.upload(getCsvInput(), csvFile("csv-body"));
    await user.click(
      screen.getByRole("button", { name: model.copy.previewImport }),
    );
    await screen.findByText(model.copy.previewSuccess);
    await user.click(
      screen.getByRole("button", { name: model.copy.confirmImport }),
    );
    await screen.findByRole("heading", {
      name: model.copy.importCommittedTitle,
    });

    const keys = commitKeys(fetchMock);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("shows read-only import state for a viewer role", async () => {
    const user = userEvent.setup();
    const viewerMe = {
      ...meSubject,
      profileId: "a-viewer",
      displayName: "Casey Patel",
      role: "viewer" as const,
    };
    installApiFetch({
      "/api/v1/session": () =>
        jsonResponse({ data: { ...sessionResult, profile: profiles[1] } }, 201),
      "/api/v1/me": () => jsonResponse({ data: viewerMe }),
    });
    render(<WealthTrackApp />);
    await signInWithPassphrase(user, "a-viewer");

    await user.click(screen.getByRole("button", { name: model.copy.import }));
    expect(screen.getByText(model.copy.viewerReadOnly)).toBeVisible();
    expect(getCsvInput()).toBeDisabled();
  });

  it("ignores late 401 responses from an earlier signed-out session", async () => {
    const user = userEvent.setup();
    let rejectFirstExport!: (error: unknown) => void;
    let signIns = 0;
    installApiFetch({
      "/api/v1/session": () => {
        signIns += 1;
        return jsonResponse(
          { data: { ...sessionResult, token: `token-${signIns}` } },
          201,
        );
      },
      "/api/v1/transactions": (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get("limit") === "500") {
          return new Promise<Response>((_resolve, reject) => {
            rejectFirstExport = reject;
          });
        }
        return responseForPath("/api/v1/transactions");
      },
    });
    render(<WealthTrackApp />);
    await signInWithPassphrase(user);
    await user.click(screen.getByRole("button", { name: model.copy.export }));
    await user.click(screen.getByRole("button", { name: model.copy.signOut }));
    await signInWithPassphrase(user, "b-planner");

    rejectFirstExport(new TypeError("late network failure"));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: model.copy.overview }),
      ).toBeVisible(),
    );
    expect(
      screen.queryByRole("heading", { name: model.copy.signInTitle }),
    ).not.toBeInTheDocument();
  });

  it("retries failed profile loads, shows auth errors, and resets account filter on household switch", async () => {
    const user = userEvent.setup();
    let failProfiles = true;
    let rejectSignIn = true;
    let activeHousehold = "household-a";
    let failExport401 = false;
    installApiFetch({
      "/api/v1/profiles": () =>
        failProfiles
          ? jsonResponse({ error: { code: "SERVER_ERROR" } }, 503)
          : responseForPath("/api/v1/profiles"),
      "/api/v1/session": () =>
        rejectSignIn
          ? jsonResponse({ error: { code: "AUTH_FAILED" } }, 401)
          : jsonResponse(
              {
                data: {
                  ...sessionResult,
                  token: `token-${activeHousehold}`,
                },
              },
              201,
            ),
      "/api/v1/me": () =>
        jsonResponse({
          data: { ...meSubject, householdId: activeHousehold },
        }),
      "/api/v1/transactions": (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get("limit") === "500" && failExport401) {
          return jsonResponse({ error: { code: "UNAUTHORIZED" } }, 401);
        }
        return responseForPath("/api/v1/transactions");
      },
    });
    render(<WealthTrackApp />);

    await screen.findByRole("button", { name: model.copy.retry });
    failProfiles = false;
    await user.click(screen.getByRole("button", { name: model.copy.retry }));

    await screen.findByLabelText(model.copy.profileLabel);
    await user.click(
      screen.getByRole("button", { name: model.copy.themeToggle }),
    );
    await user.type(
      screen.getByLabelText(model.copy.passphraseLabel),
      "wrong-passphrase",
    );
    await user.click(
      screen.getByRole("button", { name: model.copy.signInButton }),
    );
    expect(await screen.findByText(model.copy.errors.authFailed)).toBeVisible();

    rejectSignIn = false;
    await user.click(
      screen.getByRole("button", { name: model.copy.signInButton }),
    );
    await screen.findByRole("heading", { name: model.copy.overview });

    await user.selectOptions(
      screen.getByRole("combobox", { name: model.copy.filterCategory }),
      "groceries",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: model.copy.account }),
      "checking",
    );
    failExport401 = true;
    await user.click(screen.getByRole("button", { name: model.copy.export }));
    await screen.findByRole("heading", { name: model.copy.signInTitle });

    activeHousehold = "household-b";
    failExport401 = false;
    await signInWithPassphrase(user, "b-planner");
    expect(
      screen.getByRole("combobox", { name: model.copy.account }),
    ).toHaveValue("");
    expect(
      screen.getByRole("combobox", { name: model.copy.filterCategory }),
    ).toHaveValue("groceries");
  });

  it("handles unauthorized or failing import preview and template downloads safely", async () => {
    const user = userEvent.setup();
    let templateStatus = 500;
    let preview401 = false;
    installApiFetch({
      "/api/v1/imports/preview": () =>
        preview401
          ? jsonResponse({ error: { code: "UNAUTHORIZED" } }, 401)
          : responseForPath("/api/v1/imports/preview"),
      "/api/v1/imports/template": () =>
        jsonResponse({ error: { code: "UNAUTHORIZED" } }, templateStatus),
    });
    render(<WealthTrackApp />);
    await signInWithPassphrase(user);
    await user.click(screen.getByRole("button", { name: model.copy.import }));

    preview401 = true;
    await user.upload(getCsvInput(), csvFile("date,row"));
    await user.click(
      screen.getByRole("button", { name: model.copy.previewImport }),
    );
    await screen.findByRole("heading", { name: model.copy.signInTitle });

    preview401 = false;
    await signInWithPassphrase(user);
    await user.click(screen.getByRole("button", { name: model.copy.import }));

    await user.click(
      screen.getByRole("link", { name: model.copy.downloadTemplate }),
    );
    expect(await screen.findByText(model.copy.previewFailure)).toBeVisible();

    templateStatus = 401;
    await user.click(
      screen.getByRole("link", { name: model.copy.downloadTemplate }),
    );
    await screen.findByRole("heading", { name: model.copy.signInTitle });
  });
});
