import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import envelope from "../../public/wealthtrack-model.json";
import {
  installApiFetch,
  jsonResponse,
} from "../../tests/wealthtrack-fixtures";
import { WealthTrackApp } from "./WealthTrackApp";

const FALLBACK_NOTICE =
  "Using bundled configuration while live settings are unavailable.";
const RETRY_LABEL = "Retry settings";

function installModelFailureFetch(
  respondModel: () => Response | Promise<Response>,
) {
  return installApiFetch({
    "/wealthtrack-model.json": () => respondModel(),
  });
}

describe("WT-R3 bundled content model fallback recovery", () => {
  for (const failure of [
    {
      label: "404 Not Found",
      respond: () => new Response("missing", { status: 404 }),
    },
    {
      label: "500 Internal Server Error",
      respond: () => new Response("server error", { status: 500 }),
    },
    {
      label: "invalid JSON body",
      respond: () =>
        new Response("{not-json", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    },
    {
      label: "invalid model schema",
      respond: () => jsonResponse({ appId: "wrong-app" }, 200),
    },
    {
      label: "network rejection",
      respond: () => Promise.reject(new TypeError("network down")),
    },
  ]) {
    it(`renders from bundled model with polite banner on ${failure.label}`, async () => {
      installModelFailureFetch(failure.respond);
      render(<WealthTrackApp />);

      expect(
        await screen.findByRole("heading", {
          name: envelope.messages.signInTitle,
          level: 1,
        }),
      ).toBeVisible();
      expect(
        screen.queryByText("CONTENT_MODEL_UNAVAILABLE"),
      ).not.toBeInTheDocument();

      const banner = screen
        .getByText(FALLBACK_NOTICE)
        .closest('[role="status"]');
      expect(banner).not.toBeNull();
      expect(banner).toBeVisible();
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeVisible();
      expect(document.title).toContain(envelope.data.app.name);
    });
  }

  it("swaps in fresh model and clears fallback banner when Retry succeeds", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const freshEnvelope = structuredClone(envelope);
    freshEnvelope.data.app.name = "WealthTrack Live";

    installModelFailureFetch(() =>
      shouldFail
        ? new Response("down", { status: 500 })
        : jsonResponse(freshEnvelope),
    );
    render(<WealthTrackApp />);

    await screen.findByText(FALLBACK_NOTICE);
    await user.click(screen.getByRole("button", { name: RETRY_LABEL }));
    expect(await screen.findByText(FALLBACK_NOTICE)).toBeVisible();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: RETRY_LABEL }));

    await waitFor(() =>
      expect(screen.queryByText(FALLBACK_NOTICE)).not.toBeInTheDocument(),
    );
    expect(screen.getByText("WealthTrack Live")).toBeVisible();
    expect(document.title).toContain("WealthTrack Live");
  });

  it("keeps the fallback banner visible across sign-in and clears it when retried inside the workspace", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const freshEnvelope = structuredClone(envelope);
    freshEnvelope.data.app.name = "WealthTrack Restored";

    installModelFailureFetch(() =>
      shouldFail
        ? new Response("down", { status: 503 })
        : jsonResponse(freshEnvelope),
    );
    render(<WealthTrackApp />);

    await screen.findByText(FALLBACK_NOTICE);
    const profileSelect = await screen.findByLabelText(
      envelope.messages.profileLabel,
    );
    await user.selectOptions(profileSelect, "a-owner");
    await user.type(
      screen.getByLabelText(envelope.messages.passphraseLabel),
      "synthetic-passphrase",
    );
    await user.click(
      screen.getByRole("button", { name: envelope.messages.signInButton }),
    );
    await screen.findByRole("heading", {
      name: envelope.messages.overview,
      level: 1,
    });
    expect(screen.getByText(FALLBACK_NOTICE)).toBeVisible();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: RETRY_LABEL }));
    await waitFor(() =>
      expect(screen.queryByText(FALLBACK_NOTICE)).not.toBeInTheDocument(),
    );
    expect(screen.getByText("WealthTrack Restored")).toBeVisible();
  });
});
