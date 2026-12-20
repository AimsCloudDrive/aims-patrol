import type { AuthUser } from "../types";
import { clearStepUpToken } from "./stepUp";

export const SSO_BASE_URL = (
  import.meta.env.VITE_SSO_BASE_URL || "https://aims.nevermonarch.cn"
).replace(/\/+$/, "");

export const CLIENT_ID = "aims-patrol";

export function getRedirectUri(): string {
  return `${window.location.origin}/auth/callback`;
}

export interface TokenSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  user: AuthUser;
}

interface TokenErrorResponse {
  error?: string;
}

/** 令牌仅保存在内存中，不写入 localStorage / sessionStorage。 */
let session: TokenSession | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let redirecting = false;
let callbackInFlight: Promise<CallbackResult> | null = null;

export function getSession(): TokenSession | null {
  return session;
}

export function clearSession(): void {
  session = null;
  clearStepUpToken();
}

// ---------- PKCE 临时存储（仅 state / code_verifier，回调后立即删除） ----------

const PKCE_KEY = "aims_patrol_pkce";
const REDIRECT_GUARD_KEY = "aims_patrol_redirect_guard";
const REDIRECT_GUARD_MS = 15000;

interface PkceRecord {
  state: string;
  verifier: string;
  redirectUri: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomUrlSafe(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

function readPkce(): PkceRecord | null {
  try {
    const raw = sessionStorage.getItem(PKCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PkceRecord>;
    if (
      typeof parsed.state === "string" &&
      typeof parsed.verifier === "string" &&
      typeof parsed.redirectUri === "string"
    ) {
      return { state: parsed.state, verifier: parsed.verifier, redirectUri: parsed.redirectUri };
    }
    return null;
  } catch {
    return null;
  }
}

function clearPkce(): void {
  try {
    sessionStorage.removeItem(PKCE_KEY);
  } catch {
    // 忽略存储不可用
  }
}

// ---------- 防循环跳转 ----------
// 仅记录“因令牌失效而重新授权”的时间戳（非令牌数据），用于阻止连续失败时的无限跳转循环；
// 任意一次接口调用成功后即清除。

function canReauthorize(): boolean {
  try {
    const last = Number(sessionStorage.getItem(REDIRECT_GUARD_KEY) || "0");
    return !last || Date.now() - last > REDIRECT_GUARD_MS;
  } catch {
    return true;
  }
}

function markReauthorize(): void {
  try {
    sessionStorage.setItem(REDIRECT_GUARD_KEY, String(Date.now()));
  } catch {
    // 忽略存储不可用
  }
}

export function clearRedirectGuard(): void {
  try {
    sessionStorage.removeItem(REDIRECT_GUARD_KEY);
  } catch {
    // 忽略存储不可用
  }
}

/**
 * 发起 OAuth 2.0 授权码 + PKCE S256 跳转（首次进入、手动重新登录、退出后重新登录）。
 */
export async function beginAuthorization(): Promise<boolean> {
  if (redirecting) return true;
  redirecting = true;
  try {
    const state = randomUrlSafe(24);
    const verifier = randomUrlSafe(48);
    const redirect = getRedirectUri();
    try {
      sessionStorage.setItem(
        PKCE_KEY,
        JSON.stringify({ state, verifier, redirectUri: redirect } satisfies PkceRecord),
      );
    } catch {
      // 存储不可用时继续跳转，回调会因 state 无法校验而提示错误
    }
    const challenge = await pkceChallenge(verifier);
    const params = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: redirect,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    window.location.assign(`${SSO_BASE_URL}/oauth/authorize?${params.toString()}`);
    return true;
  } catch {
    redirecting = false;
    return false;
  }
}

/**
 * 令牌刷新失败后重新发起授权；短时间内重复失败会返回 false，避免循环重定向。
 */
export async function reauthorize(): Promise<boolean> {
  if (redirecting) return true;
  if (!canReauthorize()) return false;
  markReauthorize();
  return beginAuthorization();
}

// ---------- 回调处理 ----------

export type CallbackResult =
  | { kind: "success"; user: AuthUser }
  | { kind: "denied" }
  | { kind: "error"; message: string };

async function doHandleCallback(): Promise<CallbackResult> {
  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");
  const code = params.get("code");
  const state = params.get("state");
  const stored = readPkce();
  clearPkce();

  if (error) {
    if (error === "access_denied") return { kind: "denied" };
    return { kind: "error", message: params.get("error_description") || `授权失败：${error}` };
  }
  if (!code) {
    return { kind: "error", message: "登录回调缺少授权码" };
  }
  if (!stored || !state || state !== stored.state) {
    return { kind: "error", message: "登录状态校验失败（state 不匹配），请重新登录" };
  }

  try {
    const res = await fetch(`${SSO_BASE_URL}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: stored.redirectUri,
        client_id: CLIENT_ID,
        code_verifier: stored.verifier,
      }),
    });
    const data = (await res.json().catch(() => null)) as (TokenResponse & TokenErrorResponse) | null;
    if (!res.ok || !data || !data.access_token || !data.refresh_token) {
      return { kind: "error", message: data?.error || `换取令牌失败（${res.status}）` };
    }
    session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
      user: data.user,
    };
    window.history.replaceState({}, "", "/");
    return { kind: "success", user: data.user };
  } catch (err) {
    return {
      kind: "error",
      message: err instanceof Error ? `网络异常，无法完成登录：${err.message}` : "网络异常，无法完成登录",
    };
  }
}

export function handleCallback(): Promise<CallbackResult> {
  if (!callbackInFlight) {
    callbackInFlight = doHandleCallback();
  }
  return callbackInFlight;
}

// ---------- 刷新令牌 ----------

export async function refreshAccessToken(): Promise<boolean> {
  if (!session?.refreshToken) return false;
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = session.refreshToken;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${SSO_BASE_URL}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        body: JSON.stringify({
          grant_type: "refresh_token",
          client_id: CLIENT_ID,
          refresh_token: refreshToken,
        }),
      });
      const data = (await res.json().catch(() => null)) as (TokenResponse & TokenErrorResponse) | null;
      if (!res.ok || !data || !data.access_token || !data.refresh_token) return false;
      // 刷新期间会话已被清空（退出/无权限）则不再写回
      if (!session) return false;
      session = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: Date.now() + data.expires_in * 1000,
        user: data.user,
      };
      return true;
    } catch {
      return false;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

// ---------- 退出登录 ----------

export function logout(): void {
  clearSession();
  clearRedirectGuard();
  redirecting = true;
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    post_logout_redirect_uri: window.location.origin,
  });
  window.location.assign(`${SSO_BASE_URL}/oauth/logout?${params.toString()}`);
}
