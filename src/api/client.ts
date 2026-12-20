import {
  SSO_BASE_URL,
  clearRedirectGuard,
  clearSession,
  getSession,
  refreshAccessToken,
} from "../auth/oauth";
import { clearStepUpToken, requestStepUp } from "../auth/stepUp";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type QueryValue = string | number | boolean | null | undefined;

export interface ApiOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** 主动要求携带 step-up token（如服务端要求二次验证的高风险操作）。 */
  stepUp?: boolean;
  /** 内部使用：step-up 接口自身不参与 step-up 重试。 */
  skipStepUp?: boolean;
  responseType?: "json" | "blob" | "text";
}

interface AuthHandlers {
  onAuthLost: (() => void) | null;
  onAccessDenied: (() => void) | null;
}

let onAuthLost: (() => void) | null = null;
let onAccessDenied: (() => void) | null = null;

export function setAuthHandlers(handlers: AuthHandlers): void {
  onAuthLost = handlers.onAuthLost;
  onAccessDenied = handlers.onAccessDenied;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${SSO_BASE_URL}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function doFetch(path: string, opts: ApiOptions, stepToken: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  const current = getSession();
  if (current) headers.Authorization = `Bearer ${current.accessToken}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (stepToken) headers["X-Step-Up-Token"] = stepToken;

  return fetch(buildUrl(path, opts.query), {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "omit",
    cache: "no-store",
  });
}

function notifyAuthLost(): void {
  clearSession();
  onAuthLost?.();
}

function notifyAccessDenied(): void {
  clearSession();
  onAccessDenied?.();
}

/**
 * 带 Bearer 令牌发送请求；401 时用 refresh_token 刷新并重试一次，
 * 刷新失败则清空内存令牌并触发重新授权。
 */
async function sendWithAuth(path: string, opts: ApiOptions, stepToken: string | null): Promise<Response> {
  let current = getSession();
  if (!current) {
    notifyAuthLost();
    throw new ApiError("登录状态已失效，请重新登录", 401);
  }
  if (current.expiresAt - 30000 <= Date.now()) {
    const refreshed = await refreshAccessToken();
    if (!refreshed || !getSession()) {
      notifyAuthLost();
      throw new ApiError("登录状态已失效，请重新登录", 401);
    }
    current = getSession();
    if (!current) {
      notifyAuthLost();
      throw new ApiError("登录状态已失效，请重新登录", 401);
    }
  }

  const usedToken = current.accessToken;
  let res = await doFetch(path, opts, stepToken);
  if (res.status !== 401) return res;

  // 若期间已被其他请求刷新，直接用新令牌重试；否则主动刷新
  let refreshed = true;
  if (getSession()?.accessToken === usedToken) {
    refreshed = await refreshAccessToken();
  }
  if (!refreshed || !getSession()) {
    notifyAuthLost();
    throw new ApiError("登录状态已失效，请重新登录", 401);
  }

  res = await doFetch(path, opts, stepToken);
  if (res.status === 401) {
    notifyAuthLost();
    throw new ApiError("登录状态已失效，请重新登录", 401);
  }
  return res;
}

async function peekError(res: Response): Promise<{ error?: string; code?: string }> {
  try {
    const cloned = res.clone();
    const data = (await cloned.json()) as { error?: unknown; code?: unknown };
    return {
      error: typeof data.error === "string" ? data.error : undefined,
      code: typeof data.code === "string" ? data.code : undefined,
    };
  } catch {
    return {};
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let message = `请求失败（${res.status}）`;
  let code: string | undefined;
  try {
    const data = (await res.json()) as { error?: unknown; code?: unknown };
    if (typeof data.error === "string" && data.error) message = data.error;
    if (typeof data.code === "string") code = data.code;
  } catch {
    // 非 JSON 错误响应，保留默认提示
  }
  return new ApiError(message, res.status, code);
}

async function parseSuccess<T>(res: Response, responseType: ApiOptions["responseType"]): Promise<T> {
  if (responseType === "blob") return (await res.blob()) as unknown as T;
  if (responseType === "text") return (await res.text()) as unknown as T;
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError("服务端返回了无法解析的数据", res.status);
  }
}

/**
 * 统一 API 层：
 * - 自动附带 Authorization: Bearer <access_token>，不带 Cookie；
 * - 401 自动 refresh 并重试一次；
 * - 403 access_denied 进入无权限页；
 * - 403 step_up_required 弹出密码验证弹窗，获取 step-up token 后自动重试原请求；
 * - 其他错误抛出后端返回的 error 字段。
 */
export async function apiFetch<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const allowStepUp = !opts.skipStepUp;
  let stepToken: string | null = null;
  if (opts.stepUp && allowStepUp) {
    stepToken = await requestStepUp("此操作涉及高风险变更，请输入当前密码完成二次验证");
  }

  let res = await sendWithAuth(path, opts, stepToken);

  if (res.status === 403 && allowStepUp) {
    const info = await peekError(res);
    if (info.code === "access_denied") {
      notifyAccessDenied();
      throw new ApiError(info.error ?? "当前账号未开通此应用访问权限", 403, "access_denied");
    }
    if (info.code === "step_up_required") {
      clearStepUpToken();
      stepToken = await requestStepUp("此操作涉及高风险变更，请输入当前密码完成二次验证", true);
      res = await sendWithAuth(path, opts, stepToken);
      if (res.status === 403) {
        const retryInfo = await peekError(res);
        if (retryInfo.code === "access_denied") {
          notifyAccessDenied();
          throw new ApiError(retryInfo.error ?? "当前账号未开通此应用访问权限", 403, "access_denied");
        }
        if (retryInfo.code === "step_up_required") {
          clearStepUpToken();
          throw new ApiError("二次验证未通过或已过期，请重试", 403, "step_up_required");
        }
      }
    }
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (err.code === "access_denied") {
      notifyAccessDenied();
    }
    throw err;
  }

  // 有成功的接口调用即认为会话可用，清除重新授权防循环标记
  clearRedirectGuard();
  return parseSuccess<T>(res, opts.responseType);
}

export function apiGet<T>(path: string, query?: Record<string, QueryValue>): Promise<T> {
  return apiFetch<T>(path, { method: "GET", query });
}

export function apiPost<T>(path: string, body?: unknown, opts: ApiOptions = {}): Promise<T> {
  return apiFetch<T>(path, { ...opts, method: "POST", body });
}

export function apiPatch<T>(path: string, body: unknown, opts: ApiOptions = {}): Promise<T> {
  return apiFetch<T>(path, { ...opts, method: "PATCH", body });
}

export function apiPut<T>(path: string, body: unknown, opts: ApiOptions = {}): Promise<T> {
  return apiFetch<T>(path, { ...opts, method: "PUT", body });
}

export function apiDelete<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  return apiFetch<T>(path, { ...opts, method: "DELETE" });
}
