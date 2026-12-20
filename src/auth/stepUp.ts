export class StepUpCancelledError extends Error {
  constructor() {
    super("已取消二次验证");
    this.name = "StepUpCancelledError";
  }
}

interface CachedStepUp {
  token: string;
  expiresAt: number;
}

type StepUpHandler = (message: string) => Promise<string>;

let cached: CachedStepUp | null = null;
let handler: StepUpHandler | null = null;
let pending: Promise<string> | null = null;

export function setStepUpHandler(fn: StepUpHandler | null): void {
  handler = fn;
}

export function storeStepUpToken(token: string, expiresInSeconds: number): void {
  cached = {
    token,
    expiresAt: Date.now() + Math.max(0, expiresInSeconds) * 1000,
  };
}

export function clearStepUpToken(): void {
  cached = null;
}

export function getCachedStepUpToken(): string | null {
  if (cached && cached.expiresAt - 5000 > Date.now()) {
    return cached.token;
  }
  cached = null;
  return null;
}

/**
 * 获取 step-up token。
 * - 非强制且缓存有效时直接复用；
 * - 否则弹出密码验证弹窗，等待用户完成验证；
 * - 并发调用共享同一次验证。
 */
export function requestStepUp(message: string, force = false): Promise<string> {
  if (!force) {
    const existing = getCachedStepUpToken();
    if (existing) return Promise.resolve(existing);
  }
  if (pending) return pending;
  if (!handler) return Promise.reject(new Error("当前无法发起二次验证"));
  const tracked: Promise<string> = handler(message).finally(() => {
    if (pending === tracked) pending = null;
  });
  pending = tracked;
  return tracked;
}
