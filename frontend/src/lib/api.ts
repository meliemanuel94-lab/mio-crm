// Typed fetch layer over the FastAPI backend. Base is the relative "/api" prefix so the
// same code works in dev (Vite proxies /api → :8001) and behind a single origin in prod.
const BASE = "/api";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

type JsonBody = unknown;

// Clerk session token (Authorization: Bearer) — set once by the signed-in shell.
let tokenGetter: (() => Promise<string | null>) | null = null;
export function setTokenGetter(fn: (() => Promise<string | null>) | null) {
  tokenGetter = fn;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = tokenGetter ? await tokenGetter() : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function send(method: string, path: string, init: { body?: BodyInit; json?: boolean } = {}): Promise<Response> {
  const headers: Record<string, string> = await authHeaders();
  if (init.json) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: init.body });
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: JsonBody): Promise<T> {
  const res = await send(method, path, body === undefined ? {} : { body: JSON.stringify(body), json: true });
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: JsonBody) => request<T>("POST", path, body ?? null);
export const apiPut = <T>(path: string, body?: JsonBody) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: JsonBody) => request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);

export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const res = await send("POST", path, { body: form });
  return (await res.json()) as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  const res = await send("GET", path);
  return res.blob();
}

// Server-sent events over POST (fetch + reader, so the Bearer header rides along).
export async function apiStream(path: string, onEvent: (data: Record<string, unknown>) => void): Promise<void> {
  const res = await send("POST", path);
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.trim();
      if (line.startsWith("data:")) {
        try {
          onEvent(JSON.parse(line.slice(5).trim()) as Record<string, unknown>);
        } catch (err) {
          console.warn("[apiStream] skipped unparsable event", err);
        }
      }
    }
  }
}

export function errorMessage(err: unknown, fallback = "Si è verificato un errore"): string {
  if (err instanceof ApiError) {
    const detail = (err.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0] && typeof detail[0] === "object") {
      const msg = (detail[0] as { msg?: string }).msg;
      if (msg) return msg.replace(/^Value error, /, "");
    }
  }
  return fallback;
}
