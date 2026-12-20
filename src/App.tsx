import { useEffect, useRef, useState } from "react";
import { setAuthHandlers } from "./api/client";
import {
  SSO_BASE_URL,
  beginAuthorization,
  clearSession,
  getSession,
  handleCallback,
  logout,
  reauthorize,
} from "./auth/oauth";
import { StepUpCancelledError, setStepUpHandler, storeStepUpToken } from "./auth/stepUp";
import type { AuthUser } from "./types";
import { StepUpModal } from "./components/StepUpModal";
import { ToastProvider } from "./components/Toast";
import { AccessRequestsPage } from "./pages/AccessRequests";
import { AppsPage } from "./pages/Apps";
import { AuditLogsPage } from "./pages/AuditLogs";
import { OverviewPage } from "./pages/Overview";
import { SettingsPage } from "./pages/Settings";
import { UsersPage } from "./pages/Users";

type Phase =
  | { name: "loading" }
  | { name: "redirecting" }
  | { name: "authenticated"; user: AuthUser }
  | { name: "denied" }
  | { name: "error"; message: string };

type NavKey = "overview" | "users" | "apps" | "requests" | "audit" | "settings";

const NAV_ITEMS: { key: NavKey; label: string; desc: string }[] = [
  { key: "overview", label: "概览", desc: "运行状态与近期活动" },
  { key: "users", label: "用户", desc: "账号、授权与会话管理" },
  { key: "apps", label: "应用", desc: "接入应用与密钥管理" },
  { key: "requests", label: "访问申请", desc: "审批用户的访问申请" },
  { key: "audit", label: "审计日志", desc: "统一审计查询与导出" },
  { key: "settings", label: "设置", desc: "门户系统设置" },
];

function renderPage(nav: NavKey) {
  switch (nav) {
    case "overview":
      return <OverviewPage />;
    case "users":
      return <UsersPage />;
    case "apps":
      return <AppsPage />;
    case "requests":
      return <AccessRequestsPage />;
    case "audit":
      return <AuditLogsPage />;
    case "settings":
      return <SettingsPage />;
  }
}

function LoadingScreen({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand-mark large">A</div>
        <h1 className="auth-title">{title}</h1>
        {desc && <p className="auth-desc">{desc}</p>}
        <div className="spinner" aria-hidden="true" />
      </div>
    </div>
  );
}

function DeniedScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand-mark large">A</div>
        <span className="badge badge-danger">无访问权限</span>
        <h1 className="auth-title">仅 admin 用户可访问门户管理应用</h1>
        <p className="auth-desc">
          当前登录账号没有门户管理应用（aims-patrol）的访问授权，该应用仅开放给 admin 用户。
        </p>
        <div className="auth-actions">
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            重新登录
          </button>
          <a className="btn" href={SSO_BASE_URL}>
            返回门户
          </a>
        </div>
      </div>
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand-mark large">A</div>
        <span className="badge badge-warning">登录失败</span>
        <h1 className="auth-title">无法完成登录</h1>
        <p className="auth-desc">{message}</p>
        <div className="auth-actions">
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            重新登录
          </button>
          <a className="btn" href={SSO_BASE_URL}>
            返回门户
          </a>
        </div>
      </div>
    </div>
  );
}

function AppShell() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [nav, setNav] = useState<NavKey>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [stepUpView, setStepUpView] = useState<{ message: string } | null>(null);
  const stepUpRef = useRef<{
    resolve: (token: string) => void;
    reject: (error: Error) => void;
  } | null>(null);

  // 启动：已有内存令牌直接进入；回调地址处理 code/state；否则自动发起 PKCE 授权
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const existing = getSession();
      if (existing) {
        if (!cancelled) setPhase({ name: "authenticated", user: existing.user });
        return;
      }
      if (window.location.pathname === "/auth/callback") {
        const result = await handleCallback();
        if (cancelled) return;
        if (result.kind === "success") {
          setPhase({ name: "authenticated", user: result.user });
        } else if (result.kind === "denied") {
          setPhase({ name: "denied" });
        } else {
          setPhase({ name: "error", message: result.message });
        }
        return;
      }
      const started = await beginAuthorization();
      if (cancelled) return;
      if (started) {
        setPhase({ name: "redirecting" });
      } else {
        setPhase({
          name: "error",
          message: "无法发起登录跳转，请稍后重试。",
        });
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // 注册 API 层的登录失效 / 无权限回调
  useEffect(() => {
    setAuthHandlers({
      onAuthLost: () => {
        clearSession();
        setPhase({ name: "redirecting" });
        void reauthorize().then((started) => {
          if (!started) {
            setPhase({
              name: "error",
              message: "登录状态反复失效，已停止自动跳转，请手动重新登录。",
            });
          }
        });
      },
      onAccessDenied: () => {
        clearSession();
        setPhase({ name: "denied" });
      },
    });
    return () => setAuthHandlers({ onAuthLost: null, onAccessDenied: null });
  }, []);

  // 注册 step-up 弹窗处理器
  useEffect(() => {
    setStepUpHandler(
      (message) =>
        new Promise<string>((resolve, reject) => {
          stepUpRef.current = { resolve, reject };
          setStepUpView({ message });
        }),
    );
    return () => setStepUpHandler(null);
  }, []);

  // 离开已登录状态时取消未完成的二次验证
  useEffect(() => {
    if (phase.name !== "authenticated" && stepUpRef.current) {
      const pending = stepUpRef.current;
      stepUpRef.current = null;
      setStepUpView(null);
      pending.reject(new StepUpCancelledError());
    }
  }, [phase.name]);

  const startManualLogin = () => {
    setPhase({ name: "redirecting" });
    void beginAuthorization().then((started) => {
      if (!started) {
        setPhase({ name: "error", message: "无法发起登录跳转，请稍后重试。" });
      }
    });
  };

  const handleStepUpSuccess = (token: string, expiresIn: number) => {
    storeStepUpToken(token, expiresIn);
    const pending = stepUpRef.current;
    stepUpRef.current = null;
    setStepUpView(null);
    pending?.resolve(token);
  };

  const handleStepUpCancel = () => {
    const pending = stepUpRef.current;
    stepUpRef.current = null;
    setStepUpView(null);
    pending?.reject(new StepUpCancelledError());
  };

  if (phase.name === "loading") {
    return <LoadingScreen title="正在加载" desc="正在检查登录状态…" />;
  }
  if (phase.name === "redirecting") {
    return <LoadingScreen title="正在跳转至统一登录" desc="即将进入 AIMS 统一身份认证…" />;
  }
  if (phase.name === "denied") {
    return <DeniedScreen onRetry={startManualLogin} />;
  }
  if (phase.name === "error") {
    return <ErrorScreen message={phase.message} onRetry={startManualLogin} />;
  }

  const user = phase.user;
  const currentNav = NAV_ITEMS.find((item) => item.key === nav) ?? NAV_ITEMS[0];
  const displayName = user.name || user.username || "admin";
  const avatarText = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
      )}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">A</div>
          <div className="brand-text">
            <div className="brand-title">AIMS 门户管理</div>
            <div className="brand-sub">Patrol Console</div>
          </div>
        </div>
        <nav className="nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item ${nav === item.key ? "active" : ""}`}
              onClick={() => {
                setNav(item.key);
                setSidebarOpen(false);
              }}
            >
              <span className="nav-label">{item.label}</span>
              <span className="nav-desc">{item.desc}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-card">
            <div className="avatar">{avatarText}</div>
            <div className="user-meta">
              <div className="user-name">{displayName}</div>
              <div className="user-handle">@{user.username}</div>
            </div>
          </div>
          <button type="button" className="btn btn-logout" onClick={logout}>
            退出登录
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="hamburger"
            aria-label="打开导航菜单"
            onClick={() => setSidebarOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <span className="topbar-title">{currentNav.label}</span>
          <span className="topbar-user">{displayName}</span>
        </header>
        <div className="content">{renderPage(nav)}</div>
      </div>

      {stepUpView && (
        <StepUpModal
          message={stepUpView.message}
          onCancel={handleStepUpCancel}
          onSuccess={handleStepUpSuccess}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
