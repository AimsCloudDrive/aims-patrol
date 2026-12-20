import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { apiDelete, apiGet, apiPatch, apiPost } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { AppItem, Paged, UserItem } from "../types";
import { errorMessage, formatTime } from "../utils";
import { Badge } from "../components/Badge";
import { ConfirmModal } from "../components/ConfirmModal";
import { Pagination } from "../components/Pagination";
import { useToast } from "../components/Toast";
import { UserAppsDrawer } from "../components/UserAppsDrawer";
import { UserSessionsDrawer } from "../components/UserSessionsDrawer";

interface ConfirmState {
  title: string;
  message: ReactNode;
  confirmText: string;
  danger?: boolean;
  run: () => Promise<void>;
}

const PAGE_SIZE = 20;

export function UsersPage() {
  const { toast } = useToast();
  const [queryInput, setQueryInput] = useState("");
  const [statusInput, setStatusInput] = useState("all");
  const [appInput, setAppInput] = useState("");
  const [applied, setApplied] = useState({ query: "", status: "all", appId: "" });
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);

  const [data, setData] = useState<Paged<UserItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [apps, setApps] = useState<AppItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [appsUser, setAppsUser] = useState<UserItem | null>(null);
  const [sessionsUser, setSessionsUser] = useState<UserItem | null>(null);

  useEffect(() => {
    apiGet<AppItem[]>("/api/patrol/apps")
      .then(setApps)
      .catch(() => {
        // 应用筛选下拉加载失败不影响主列表
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiGet<Paged<UserItem>>("/api/patrol/users", {
        query: applied.query,
        status: applied.status === "all" ? undefined : applied.status,
        app_id: applied.appId,
        page,
        page_size: PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      setError(errorMessage(err, "加载用户列表失败"));
    } finally {
      setLoading(false);
    }
  }, [applied, page, tick]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setApplied({ query: queryInput.trim(), status: statusInput, appId: appInput });
    setTick((value) => value + 1);
  };

  const resetSearch = () => {
    setQueryInput("");
    setStatusInput("all");
    setAppInput("");
    setPage(1);
    setApplied({ query: "", status: "all", appId: "" });
    setTick((value) => value + 1);
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.run();
      setConfirm(null);
    } catch (err) {
      setConfirm(null);
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err), "error");
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const toggleDisabled = (user: UserItem) => {
    if (user.disabled) {
      void (async () => {
        setBusy(`${user.id}:toggle`);
        try {
          await apiPatch(`/api/patrol/users/${user.id}`, { disabled: false });
          toast(`已启用用户 ${user.username}`, "success");
          await load();
        } catch (err) {
          if (!(err instanceof StepUpCancelledError)) {
            toast(errorMessage(err, "操作失败"), "error");
          }
        } finally {
          setBusy(null);
        }
      })();
      return;
    }
    setConfirm({
      title: "禁用用户",
      message: `确认禁用用户「${user.username}」？禁用后该用户的所有会话与刷新令牌将立即失效。`,
      confirmText: "禁用",
      danger: true,
      run: async () => {
        await apiPatch(`/api/patrol/users/${user.id}`, { disabled: true });
        toast(`已禁用用户 ${user.username}`, "success");
        await load();
      },
    });
  };

  const forceLogout = (user: UserItem) => {
    setConfirm({
      title: "强制下线",
      message: `确认强制下线用户「${user.username}」？该用户的全部登录会话、刷新令牌与未兑换授权码将被清除。`,
      confirmText: "强制下线",
      danger: true,
      run: async () => {
        await apiPost(`/api/patrol/users/${user.id}/logout`);
        toast(`已强制下线用户 ${user.username}`, "success");
        await load();
      },
    });
  };

  const sendPasswordReset = async (user: UserItem) => {
    setBusy(`${user.id}:reset`);
    try {
      await apiPost(`/api/patrol/users/${user.id}/password-reset`);
      toast(`密码重置邮件已发送至 ${user.email}`, "success");
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "发送密码重置邮件失败"), "error");
      }
    } finally {
      setBusy(null);
    }
  };

  const deleteUser = (user: UserItem) => {
    setConfirm({
      title: "删除用户",
      message: `确认永久删除用户「${user.username}」？该用户的授权、会话、密码重置记录与访问申请将被级联清理，此操作不可恢复。`,
      confirmText: "删除用户",
      danger: true,
      run: async () => {
        await apiDelete(`/api/patrol/users/${user.id}`, { stepUp: true });
        toast(`已删除用户 ${user.username}`, "success");
        if (data && data.items.length === 1 && page > 1) {
          setPage(page - 1);
        } else {
          await load();
        }
      },
    });
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>用户</h1>
          <p className="page-desc">管理门户用户、账号状态、应用授权与会话</p>
        </div>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>

      <form className="toolbar card" onSubmit={submitSearch}>
        <div className="field field-grow">
          <label htmlFor="user-query">搜索</label>
          <input
            id="user-query"
            className="input"
            value={queryInput}
            placeholder="账号 / 邮箱 / 名称"
            onChange={(event) => setQueryInput(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="user-status">状态</label>
          <select
            id="user-status"
            className="select"
            value={statusInput}
            onChange={(event) => setStatusInput(event.target.value)}
          >
            <option value="all">全部状态</option>
            <option value="active">正常</option>
            <option value="disabled">已禁用</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="user-app">可访问应用</label>
          <select
            id="user-app"
            className="select"
            value={appInput}
            onChange={(event) => setAppInput(event.target.value)}
          >
            <option value="">全部应用</option>
            {apps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name}（{app.id}）
              </option>
            ))}
          </select>
        </div>
        <div className="toolbar-actions">
          <button type="submit" className="btn btn-primary">
            查询
          </button>
          <button type="button" className="btn" onClick={resetSearch}>
            重置
          </button>
        </div>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="card">
        {loading && !data ? (
          <div className="loading">加载中…</div>
        ) : data && data.items.length === 0 ? (
          <div className="empty">没有符合条件的用户</div>
        ) : data ? (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>账号</th>
                    <th>名称</th>
                    <th>邮箱</th>
                    <th>状态</th>
                    <th>邮箱验证</th>
                    <th>可访问应用</th>
                    <th>最近登录</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((user) => {
                    const toggleBusy = busy === `${user.id}:toggle`;
                    const resetBusy = busy === `${user.id}:reset`;
                    const noEmail = !user.email;
                    return (
                      <tr key={user.id}>
                        <td>
                          <div className="cell-main">
                            <span className="strong">{user.username}</span>
                            {user.system && <Badge tone="info">系统</Badge>}
                          </div>
                          <div className="cell-sub mono" title={user.id}>
                            {user.id}
                          </div>
                        </td>
                        <td>{user.name || "—"}</td>
                        <td>{user.email || <span className="muted">—</span>}</td>
                        <td>
                          {user.disabled ? (
                            <Badge tone="danger">已禁用</Badge>
                          ) : (
                            <Badge tone="success">正常</Badge>
                          )}
                        </td>
                        <td>
                          {noEmail ? (
                            <span className="muted">—</span>
                          ) : user.email_verified ? (
                            <Badge tone="success">已验证</Badge>
                          ) : (
                            <Badge tone="warning">未验证</Badge>
                          )}
                        </td>
                        <td>{user.app_count}</td>
                        <td className="nowrap">
                          {user.last_login_at ? (
                            formatTime(user.last_login_at)
                          ) : (
                            <span className="muted">从未登录</span>
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setAppsUser(user)}
                            >
                              应用权限
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setSessionsUser(user)}
                            >
                              会话
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${user.disabled ? "btn-primary" : ""}`}
                              disabled={user.system || toggleBusy}
                              title={user.system ? "系统账号受保护，不可禁用或启用" : undefined}
                              onClick={() => toggleDisabled(user)}
                            >
                              {toggleBusy ? "处理中…" : user.disabled ? "启用" : "禁用"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={user.system}
                              title={
                                user.system ? "admin 用户只能通过命令行重置" : undefined
                              }
                              onClick={() => forceLogout(user)}
                            >
                              强制下线
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={user.system || noEmail || resetBusy}
                              title={
                                user.system
                                  ? "admin 用户无邮箱，只能通过命令行重置密码"
                                  : noEmail
                                    ? "该账号没有邮箱"
                                    : undefined
                              }
                              onClick={() => void sendPasswordReset(user)}
                            >
                              {resetBusy ? "发送中…" : "重置邮件"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={user.system}
                              title={user.system ? "系统账号受保护，不可删除" : undefined}
                              onClick={() => deleteUser(user)}
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              pageSize={data.page_size}
              total={data.total}
              disabled={loading}
              onChange={(next) => setPage(next)}
            />
          </>
        ) : null}
      </section>

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          confirmText={confirm.confirmText}
          danger={confirm.danger}
          busy={confirmBusy}
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}

      {appsUser && (
        <UserAppsDrawer
          user={appsUser}
          onClose={() => setAppsUser(null)}
          onSaved={() => void load()}
        />
      )}

      {sessionsUser && (
        <UserSessionsDrawer user={sessionsUser} onClose={() => setSessionsUser(null)} />
      )}
    </div>
  );
}
