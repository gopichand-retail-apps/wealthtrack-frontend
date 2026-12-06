import { useCallback, useState } from "react";
import { createImportIntent } from "../lib/importIntent";
import type { ImportOutcome } from "../lib/importOutcome";
import type { ImportPreview } from "../lib/types";

export function useImportDraft() {
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [intent] = useState(createImportIntent);

  const discardAll = useCallback(() => {
    intent.discard();
    setCsvText("");
    setFileName("");
    setPreview(null);
    setError(null);
    setOutcome(null);
  }, [intent]);

  return {
    csvText,
    setCsvText,
    fileName,
    setFileName,
    preview,
    setPreview,
    error,
    setError,
    outcome,
    setOutcome,
    intent,
    discardAll,
  };
}

export type ImportDraftController = ReturnType<typeof useImportDraft>;
