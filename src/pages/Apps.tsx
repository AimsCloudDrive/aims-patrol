import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiDelete, apiGet, apiPost } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { AppItem } from "../types";
import { errorMessage, formatTime } from "../utils";
import { Badge } from "../components/Badge";
import { AppFormModal } from "../components/AppFormModal";
import { ConfirmModal } from "../components/ConfirmModal";
import { Modal } from "../components/Modal";
import { SecretModal } from "../components/SecretModal";
import { useToast } from "../components/Toast";

interface ConfirmState {
  title: string;
  message: ReactNode;
  confirmText: string;
  danger?: boolean;
  run: () => Promise<void>;
}

export function AppsPage() {
  const { toast } = useToast();
  const [apps, setApps] = useState<AppItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [formTarget, setFormTarget] = useState<{ app: AppItem | null } | null>(null);
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [bulkApp, setBulkApp] = useState<AppItem | null>(null);
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setApps(await apiGet<AppItem[]>("/api/patrol/apps"));
    } catch (err) {
      setError(errorMessage(err, "加载应用列表失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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

  const handleSaved = (clientSecret: string | null) => {
    const isCreate = formTarget?.app === null;
    setFormTarget(null);
    if (clientSecret) {
      setSecret({
        title: isCreate ? "应用创建成功 · 一次性密钥" : "新密钥",
        value: clientSecret,
      });
    }
    toast(isCreate ? "应用已创建" : "应用已更新", "success");
    void load();
  };

  const rotateSecret = (app: AppItem) => {
    setConfirm({
      title: "轮换应用密钥",
      message: `确认轮换应用「${app.name}」的 client_secret？旧密钥将立即失效，该应用现有的刷新令牌与未兑换授权码也会被清除。`,
      confirmText: "轮换密钥",
      danger: true,
      run: async () => {
        const res = await apiPost<{ client_secret: string }>(
          `/api/patrol/apps/${app.id}/rotate-secret`,
          undefined,
          { stepUp: true },
        );
        toast("密钥已轮换", "success");
        setSecret({ title: `新密钥 · ${app.name}`, value: res.client_secret });
        await load();
      },
    });
  };

  const deleteApp = (app: AppItem) => {
    setConfirm({
      title: "删除应用",
      message: `确认永久删除应用「${app.name}」？其授权关系、授权码与刷新令牌将被级联清理，此操作不可恢复。`,
      confirmText: "删除应用",
      danger: true,
      run: async () => {
        await apiDelete(`/api/patrol/apps/${app.id}`, { stepUp: true });
        toast(`已删除应用 ${app.name}`, "success");
        await load();
      },
    });
  };

  const runBulk = async (app: AppItem, action: "grant_all" | "revoke_all") => {
    setBulkBusy(action);
    try {
      const res = await apiPost<{ ok: boolean; affected: number }>(
        `/api/patrol/apps/${app.id}/grants/bulk`,
        { action },
        { stepUp: true },
      );
      toast(
        action === "grant_all"
          ? `已授权给 ${res.affected} 位非 admin 用户`
          : `已撤销 ${res.affected} 条非 admin 用户授权`,
        "success",
      );
      setBulkApp(null);
      await load();
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "批量操作失败"), "error");
      }
    } finally {
      setBulkBusy(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>应用</h1>
          <p className="page-desc">管理接入应用、回调地址、密钥与批量授权</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            {loading ? "刷新中…" : "刷新"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setFormTarget({ app: null })}
          >
            新建应用
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="card">
        {loading && !apps ? (
          <div className="loading">加载中…</div>
        ) : apps && apps.length === 0 ? (
          <div className="empty">暂无应用</div>
        ) : apps ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>client_id</th>
                  <th>类型</th>
                  <th>入口地址</th>
                  <th>状态</th>
                  <th>默认开放</th>
                  <th>授权人数</th>
                  <th>最近审计</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <div className="cell-main">
                        <span className="strong">{app.name}</span>
                        {app.is_system && <Badge tone="info">系统</Badge>}
                      </div>
                    </td>
                    <td className="mono">{app.id}</td>
                    <td>
                      <Badge tone={app.client_type === "public" ? "warning" : "muted"}>
                        {app.client_type}
                      </Badge>
                    </td>
                    <td className="cell-url">
                      {app.home_url ? (
                        <a href={app.home_url} target="_blank" rel="noreferrer">
                          {app.home_url}
                        </a>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {app.enabled ? (
                        <Badge tone="success">已启用</Badge>
                      ) : (
                        <Badge tone="muted">已停用</Badge>
                      )}
                    </td>
                    <td>
                      {app.default_accessible ? (
                        <Badge tone="warning">是</Badge>
                      ) : (
                        <span className="muted">否</span>
                      )}
                    </td>
                    <td>{app.grant_count}</td>
                    <td className="nowrap">
                      {app.last_audit_at ? (
                        formatTime(app.last_audit_at)
                      ) : (
                        <span className="muted">暂无上报</span>
                      )}
                    </td>
                    <td>
                      {app.is_system ? (
                        <span className="muted small">系统应用只读</span>
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setFormTarget({ app })}
                          >
                            编辑
                          </button>
                          {app.client_type === "confidential" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => rotateSecret(app)}
                            >
                              轮换密钥
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setBulkApp(app)}
                          >
                            批量授权
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => deleteApp(app)}
                          >
                            删除
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {formTarget && (
        <AppFormModal
          app={formTarget.app}
          onClose={() => setFormTarget(null)}
          onSaved={handleSaved}
        />
      )}

      {secret && (
        <SecretModal title={secret.title} secret={secret.value} onClose={() => setSecret(null)} />
      )}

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

      {bulkApp && (
        <Modal
          title={`批量授权 · ${bulkApp.name}`}
          onClose={bulkBusy ? () => undefined : () => setBulkApp(null)}
          closable={!bulkBusy}
          width={500}
          footer={
            <button
              type="button"
              className="btn"
              onClick={() => setBulkApp(null)}
              disabled={bulkBusy !== null}
            >
              关闭
            </button>
          }
        >
          <p className="confirm-message">
            当前应用共有 {bulkApp.grant_count} 条授权。批量操作仅影响非 admin 用户，admin
            始终保持全部应用授权，且操作需要二次验证。
          </p>
          <div className="bulk-block">
            <div>
              <h3>授权给所有非 admin 用户</h3>
              <p className="muted small">为全部非 admin 用户写入该应用授权（已有授权保持不变）。</p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={bulkBusy !== null}
              onClick={() => void runBulk(bulkApp, "grant_all")}
            >
              {bulkBusy === "grant_all" ? "处理中…" : "全部授权"}
            </button>
          </div>
          <div className="bulk-block bulk-danger">
            <div>
              <h3>撤销全部非 admin 用户授权</h3>
              <p className="muted small">删除该应用下所有非 admin 用户的授权记录。</p>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={bulkBusy !== null}
              onClick={() => void runBulk(bulkApp, "revoke_all")}
            >
              {bulkBusy === "revoke_all" ? "处理中…" : "全部撤销"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
