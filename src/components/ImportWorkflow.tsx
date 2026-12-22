"use client";

import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  commitImport,
  downloadTemplate,
  previewImport,
} from "../lib/api";
import { copy, nestedCopy } from "../lib/format";
import { classifyCommitFailure } from "../lib/importOutcome";
import {
  useImportDraft,
  type ImportDraftController,
} from "../hooks/useImportDraft";
import type { HouseholdRole, PublicModel } from "../lib/types";
import { ImportOutcomePanel } from "./ImportOutcomePanel";
import { ImportChooserPanel, ImportPreviewPanel } from "./ImportPanels";

interface ImportWorkflowProps {
  model: PublicModel;
  token?: string;
  role?: HouseholdRole;
  draft?: ImportDraftController;
  onUnauthorized?: (token: string) => void;
  onComplete: () => void;
}

export function ImportWorkflow({
  model,
  token = "test-token",
  role = "planner",
  draft,
  onUnauthorized,
  onComplete,
}: ImportWorkflowProps) {
  const localDraft = useImportDraft();
  const activeDraft = draft ?? localDraft;
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const outcomeHeading = useRef<HTMLHeadingElement>(null);
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const readOnly = role === "viewer";
  const canCommit = Boolean(
    !readOnly &&
    activeDraft.preview &&
    activeDraft.preview.validCount > 0 &&
    activeDraft.preview.invalidCount === 0,
  );
  const outcomeKind = activeDraft.outcome?.kind;

  useEffect(() => {
    if (outcomeKind) outcomeHeading.current?.focus();
  }, [outcomeKind]);

  const actions = createImportActions({
    model,
    token,
    tokenRef,
    draft: activeDraft,
    readOnly,
    canCommit,
    setBusy,
    onUnauthorized,
    onComplete,
  });

  return (
    <div className="import-layout">
      <ImportChooserPanel
        model={model}
        draft={activeDraft}
        readOnly={readOnly}
        busy={busy}
        onFile={(file) => void actions.readFile(file)}
        onPreview={() => void actions.showPreview()}
        onDownloadTemplate={() => void actions.downloadCsvTemplate()}
      />
      {activeDraft.outcome ? (
        <ImportOutcomePanel
          model={model}
          outcome={activeDraft.outcome}
          headingRef={outcomeHeading}
        />
      ) : null}
      {activeDraft.preview ? (
        <ImportPreviewPanel
          model={model}
          preview={activeDraft.preview}
          canCommit={canCommit}
          busy={busy}
          retrying={activeDraft.outcome?.kind === "awaiting"}
          onCommit={() => void actions.commit()}
        />
      ) : null}
    </div>
  );
}

function createImportActions(options: {
  model: PublicModel;
  token: string;
  tokenRef: React.MutableRefObject<string>;
  draft: ImportDraftController;
  readOnly: boolean;
  canCommit: boolean;
  setBusy: React.Dispatch<React.SetStateAction<"preview" | "commit" | null>>;
  onUnauthorized?: (token: string) => void;
  onComplete: () => void;
}) {
  const {
    model,
    token,
    tokenRef,
    draft,
    readOnly,
    canCommit,
    setBusy,
    onUnauthorized,
    onComplete,
  } = options;

  function handleAuthError(error: unknown, callToken: string): boolean {
    if (error instanceof ApiError && error.status === 401) {
      onUnauthorized?.(callToken);
      return true;
    }
    return false;
  }

  async function readFile(file: File | undefined) {
    if (!file || readOnly) return;
    if (file.type !== "text/csv" && !file.name.toLowerCase().endsWith(".csv")) {
      draft.setError(copy(model, "invalidFile"));
      return;
    }
    if (file.size > model.csv.maximumBytes) {
      draft.setError(nestedCopy(model, "importIssues", "payloadTooLarge"));
      return;
    }
    draft.setError(null);
    draft.setOutcome(null);
    draft.setPreview(null);
    draft.setFileName(file.name);
    draft.setCsvText(await file.text());
  }

  async function showPreview() {
    if (readOnly) return;
    const callToken = token;
    setBusy("preview");
    draft.setError(null);
    draft.setOutcome(null);
    try {
      const nextPreview = await previewImport(model, callToken, draft.csvText);
      if (tokenRef.current !== callToken) return;
      draft.setPreview(nextPreview);
      if (nextPreview.invalidCount) {
        draft.setOutcome({
          kind: "needsCorrection",
          issues: nextPreview.invalidRows,
        });
      }
    } catch (requestError) {
      if (tokenRef.current !== callToken) return;
      if (handleAuthError(requestError, callToken)) return;
      draft.setError(
        requestError instanceof ApiError
          ? requestError.message
          : copy(model, "previewFailure"),
      );
    } finally {
      setBusy(null);
    }
  }

  async function commit() {
    if (!canCommit || !draft.preview) return;
    const callToken = token;
    setBusy("commit");
    draft.setError(null);
    draft.setOutcome((cur) => (cur?.kind === "awaiting" ? cur : null));
    const key = draft.intent.keyFor(draft.csvText);
    try {
      const result = await commitImport(model, callToken, draft.csvText, key);
      if (tokenRef.current !== callToken) return;
      draft.intent.discard();
      draft.setOutcome({
        kind: result.replayed ? "replayed" : "committed",
        result,
      });
      onComplete();
      draft.setPreview(null);
      draft.setCsvText("");
      draft.setFileName("");
    } catch (requestError) {
      if (tokenRef.current !== callToken) return;
      if (handleAuthError(requestError, callToken)) return;
      const failure = classifyCommitFailure(requestError);
      if (failure.discardKey) {
        draft.intent.discard();
        draft.setPreview(null);
      }
      draft.setOutcome(failure.outcome);
    } finally {
      setBusy(null);
    }
  }

  async function downloadCsvTemplate() {
    const callToken = token;
    try {
      const response = await downloadTemplate(model, callToken);
      if (tokenRef.current !== callToken) return;
      if (response.status === 401) {
        onUnauthorized?.(callToken);
        return;
      }
      if (!response.ok) throw new Error(copy(model, "previewFailure"));
      saveDownload(await response.blob(), model.csv.sampleFileName);
    } catch (requestError) {
      if (tokenRef.current !== callToken) return;
      draft.setError(
        requestError instanceof ApiError
          ? requestError.message
          : copy(model, "previewFailure"),
      );
    }
  }

  return { readFile, showPreview, commit, downloadCsvTemplate };
}

function saveDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
