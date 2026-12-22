import { z } from "zod";
import { resolveApiBaseUrl } from "../config";
import { copy, nestedCopy } from "./format";
import {
  accountListSchema,
  billListSchema,
  budgetListSchema,
  financeSummarySchema,
  goalListSchema,
  healthSchema,
  importIssueListSchema,
  importPreviewSchema,
  importResultSchema,
  meSubjectSchema,
  profileListSchema,
  publicModelSchema,
  sessionResultSchema,
  signOutSchema,
  transactionListSchema,
} from "./schemas";
import type { ImportIssue, PublicModel } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  /** Row issues the server attached to a rejected import; empty otherwise. */
  readonly details: ImportIssue[] = [];

  constructor(
    message: string,
    status: number,
    code: string,
    requestId: string | null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/** A server refusal that names the rows to fix, such as a rejected commit. */
export class ImportRowsError extends ApiError {
  readonly details: ImportIssue[];

  constructor(source: ApiError, details: ImportIssue[]) {
    super(source.message, source.status, source.code, source.requestId);
    this.name = "ImportRowsError";
    this.details = details;
  }
}

const errorCopyByCode: Readonly<Record<string, string>> = {
  INVALID_PERIOD: "invalidRequest",
  INVALID_FILTER: "invalidRequest",
  INVALID_CATEGORY: "invalidRequest",
  INVALID_IMPORT_REQUEST: "invalidRequest",
  INVALID_SESSION_REQUEST: "invalidRequest",
  IDEMPOTENCY_KEY_REQUIRED: "invalidRequest",
  IDEMPOTENCY_KEY_REUSED: "idempotencyKeyReused",
  INVALID_JSON: "invalidRequest",
  INVALID_CSV: "invalidCsv",
  PAYLOAD_TOO_LARGE: "payloadTooLarge",
  ORIGIN_NOT_ALLOWED: "originNotAllowed",
  UNAUTHORIZED: "unauthorized",
  AUTH_FAILED: "authFailed",
  FORBIDDEN: "forbidden",
  SIGN_IN_THROTTLED: "signInThrottled",
  ACCOUNT_NOT_FOUND: "notFound",
  NOT_FOUND: "notFound",
  RATE_LIMITED: "rateLimited",
  INTERNAL_ERROR: "server",
};

function getErrorMessage(model: PublicModel, code: string): string {
  return nestedCopy(model, "errors", errorCopyByCode[code] ?? "server");
}

function bearerHeaders(token: string, extra?: HeadersInit): HeadersInit {
  return { Authorization: `Bearer ${token}`, ...extra };
}

type RequestOptions = {
  signal?: AbortSignal;
  method?: string;
  body?: string;
  headers?: HeadersInit;
};

async function sendRequest(
  model: PublicModel,
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  try {
    return await fetch(`${model.app.apiBaseUrl}${path}`, {
      method: options.method ?? "GET",
      signal: options.signal,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      body: options.body,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      copy(model, "serviceUnavailable"),
      0,
      "SERVICE_UNAVAILABLE",
      null,
    );
  }
}

export function parsePublicModel(payload: unknown): PublicModel {
  const parsed = publicModelSchema.safeParse(payload);
  if (!parsed.success) throw new Error("Public content model is invalid.");
  return {
    ...parsed.data,
    app: {
      ...parsed.data.app,
      apiBaseUrl: resolveApiBaseUrl(parsed.data.app.apiBaseUrl),
    },
  };
}

export async function loadModel(signal?: AbortSignal): Promise<PublicModel> {
  const response = await fetch("/wealthtrack-model.json", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Public content model is unavailable.");
  const payload: unknown = await response.json();
  return parsePublicModel(payload);
}

async function requestData<T>(
  model: PublicModel,
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const response = await sendRequest(model, path, options);
  const requestId = response.headers.get("x-request-id");
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      nestedCopy(model, "errors", "server"),
      response.status,
      "INVALID_RESPONSE",
      requestId,
    );
  }
  if (!response.ok) {
    const parsedError = z
      .object({
        error: z.object({
          code: z.string().min(1),
          details: z.unknown().optional(),
        }),
      })
      .safeParse(payload);
    const errorCode = parsedError.success
      ? parsedError.data.error.code
      : "REQUEST_FAILED";
    const issues = importIssueListSchema.safeParse(
      parsedError.success ? parsedError.data.error.details : undefined,
    );
    const error = new ApiError(
      getErrorMessage(model, errorCode),
      response.status,
      errorCode,
      requestId,
    );
    throw issues.success ? new ImportRowsError(error, issues.data) : error;
  }
  const data =
    typeof payload === "object" && payload !== null && "data" in payload
      ? payload.data
      : undefined;
  const parsed = schema.safeParse(data);
  if (!parsed.success)
    throw new ApiError(
      nestedCopy(model, "errors", "server"),
      response.status,
      "INVALID_RESPONSE",
      requestId,
    );
  return parsed.data;
}

function query(filters: {
  days?: number;
  category?: string;
  accountId?: string;
  search?: string;
  limit?: number;
}) {
  const parameters = new URLSearchParams();
  if (filters.days) parameters.set("days", String(filters.days));
  if (filters.category) parameters.set("category", filters.category);
  if (filters.accountId) parameters.set("accountId", filters.accountId);
  if (filters.search) parameters.set("search", filters.search);
  if (filters.limit) parameters.set("limit", String(filters.limit));
  const value = parameters.toString();
  return value ? `?${value}` : "";
}

export function getHealth(model: PublicModel, signal?: AbortSignal) {
  return requestData(model, "/health", healthSchema, { signal });
}

export function getProfiles(model: PublicModel, signal?: AbortSignal) {
  return requestData(model, "/profiles", profileListSchema, { signal });
}

export function createSession(
  model: PublicModel,
  credentials: { profileId: string; passphrase: string },
) {
  return requestData(model, "/session", sessionResultSchema, {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

export function getMe(model: PublicModel, token: string, signal?: AbortSignal) {
  return requestData(model, "/me", meSubjectSchema, {
    signal,
    headers: bearerHeaders(token),
  });
}

export function deleteSession(model: PublicModel, token: string) {
  return requestData(model, "/session", signOutSchema, {
    method: "DELETE",
    headers: bearerHeaders(token),
  });
}

export function getSummary(
  model: PublicModel,
  token: string,
  days: number,
  signal?: AbortSignal,
) {
  return requestData(
    model,
    `/summary${query({ days })}`,
    financeSummarySchema,
    { signal, headers: bearerHeaders(token) },
  );
}

export function getAccounts(
  model: PublicModel,
  token: string,
  signal?: AbortSignal,
) {
  return requestData(model, "/accounts", accountListSchema, {
    signal,
    headers: bearerHeaders(token),
  });
}

export function getTransactions(
  model: PublicModel,
  token: string,
  filters: {
    days?: number;
    category?: string;
    accountId?: string;
    search?: string;
    limit?: number;
  },
  signal?: AbortSignal,
) {
  return requestData(
    model,
    `/transactions${query(filters)}`,
    transactionListSchema,
    { signal, headers: bearerHeaders(token) },
  );
}

export function getBudgets(
  model: PublicModel,
  token: string,
  signal?: AbortSignal,
) {
  return requestData(model, "/budgets", budgetListSchema, {
    signal,
    headers: bearerHeaders(token),
  });
}

export function getGoals(
  model: PublicModel,
  token: string,
  signal?: AbortSignal,
) {
  return requestData(model, "/goals", goalListSchema, {
    signal,
    headers: bearerHeaders(token),
  });
}

export function getBills(
  model: PublicModel,
  token: string,
  signal?: AbortSignal,
) {
  return requestData(model, "/bills", billListSchema, {
    signal,
    headers: bearerHeaders(token),
  });
}

export function downloadTemplate(model: PublicModel, token: string) {
  return sendRequest(model, "/imports/template", {
    headers: bearerHeaders(token),
  });
}

export function previewImport(
  model: PublicModel,
  token: string,
  csvText: string,
) {
  return requestData(model, "/imports/preview", importPreviewSchema, {
    method: "POST",
    headers: bearerHeaders(token),
    body: JSON.stringify({ csvText }),
  });
}

export function commitImport(
  model: PublicModel,
  token: string,
  csvText: string,
  idempotencyKey: string,
) {
  return requestData(model, "/imports", importResultSchema, {
    method: "POST",
    headers: bearerHeaders(token, { "Idempotency-Key": idempotencyKey }),
    body: JSON.stringify({ csvText }),
  });
}

export function exportTransactions(
  model: PublicModel,
  token: string,
  filters: { days?: number; category?: string; accountId?: string },
) {
  return sendRequest(
    model,
    `/transactions${query({ ...filters, limit: 500 })}`,
    { headers: bearerHeaders(token) },
  );
}
