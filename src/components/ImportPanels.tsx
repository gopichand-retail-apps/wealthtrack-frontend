import {
  Download,
  FileUp,
  LoaderCircle,
  RotateCcw,
  Upload,
} from "lucide-react";
import { copy, formatMoney } from "../lib/format";
import type { ImportDraftController } from "../hooks/useImportDraft";
import type { ImportPreview, PublicModel } from "../lib/types";

export function ImportChooserPanel({
  model,
  draft,
  readOnly,
  busy,
  onFile,
  onPreview,
  onDownloadTemplate,
}: {
  model: PublicModel;
  draft: ImportDraftController;
  readOnly: boolean;
  busy: "preview" | "commit" | null;
  onFile: (file: File | undefined) => void;
  onPreview: () => void;
  onDownloadTemplate: () => void;
}) {
  return (
    <section className="panel import-panel">
      <div className="panel-heading-row">
        <div>
          <span className="section-kicker">{copy(model, "import")}</span>
          <h2>{copy(model, "importDescription")}</h2>
        </div>
        <a
          className="text-action"
          href="#csv-template"
          onClick={(event) => {
            event.preventDefault();
            onDownloadTemplate();
          }}
        >
          <Download size={15} aria-hidden="true" />
          {copy(model, "downloadTemplate")}
        </a>
      </div>
      {readOnly ? (
        <p className="inline-error" role="status">
          {copy(model, "viewerReadOnly")}
        </p>
      ) : null}
      <label className="drop-zone" htmlFor="wealthtrack-csv">
        <span className="drop-icon">
          <FileUp size={21} aria-hidden="true" />
        </span>
        <strong>{draft.fileName || copy(model, "dropFile")}</strong>
        <small>
          {copy(model, "chooseFile")} · {model.csv.maximumRows} ·{" "}
          {Math.round(model.csv.maximumBytes / 1024)} KB
        </small>
        <input
          id="wealthtrack-csv"
          type="file"
          accept=".csv,text/csv"
          disabled={readOnly || busy !== null}
          onChange={(event) => onFile(event.target.files?.[0])}
        />
      </label>
      {draft.error ? (
        <p className="notice" role="status">
          {draft.error}
        </p>
      ) : null}
      {draft.csvText ? (
        <p className="selected-file">
          <FileUp size={14} aria-hidden="true" />
          {copy(model, "selectedFile")}: {draft.fileName}
        </p>
      ) : null}
      <div className="import-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={draft.discardAll}
          disabled={!draft.csvText || busy !== null}
        >
          <RotateCcw size={14} aria-hidden="true" />
          {copy(model, "cancelImport")}
        </button>
        <button
          type="button"
          className="button button-primary"
          onClick={onPreview}
          disabled={readOnly || !draft.csvText || busy !== null}
        >
          {busy === "preview" ? (
            <LoaderCircle className="spin" size={15} aria-hidden="true" />
          ) : (
            <Upload size={15} aria-hidden="true" />
          )}
          {busy === "preview"
            ? copy(model, "previewing")
            : copy(model, "previewImport")}
        </button>
      </div>
    </section>
  );
}

export function ImportPreviewPanel({
  model,
  preview,
  canCommit,
  busy,
  retrying,
  onCommit,
}: {
  model: PublicModel;
  preview: ImportPreview;
  canCommit: boolean;
  busy: "preview" | "commit" | null;
  retrying: boolean;
  onCommit: () => void;
}) {
  return (
    <section className="panel preview-panel" aria-labelledby="preview-title">
      <div className="panel-heading-row">
        <div>
          <span className="section-kicker">{copy(model, "previewImport")}</span>
          <h2 id="preview-title">{copy(model, "previewTitle")}</h2>
          <p>{copy(model, "previewDescription")}</p>
        </div>
      </div>
      <div className="preview-summary">
        <div>
          <span>{copy(model, "validRows")}</span>
          <strong>{preview.validCount}</strong>
        </div>
        <div>
          <span>{copy(model, "invalidRows")}</span>
          <strong className={preview.invalidCount ? "is-negative" : ""}>
            {preview.invalidCount}
          </strong>
        </div>
        <div>
          <span>{copy(model, "importTotal")}</span>
          <strong>{formatMoney(model, preview.netAmountCents)}</strong>
        </div>
      </div>
      {preview.invalidCount === 0 ? (
        <p className="import-ready" role="status">
          {copy(model, "previewSuccess")}
        </p>
      ) : null}
      <button
        type="button"
        className="button button-primary"
        disabled={!canCommit || busy !== null}
        onClick={onCommit}
      >
        {busy === "commit" ? (
          <LoaderCircle className="spin" size={15} aria-hidden="true" />
        ) : (
          <Upload size={15} aria-hidden="true" />
        )}
        {busy === "commit"
          ? copy(model, "importing")
          : copy(model, retrying ? "importRetry" : "confirmImport")}
      </button>
    </section>
  );
}
