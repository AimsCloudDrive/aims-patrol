import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { UserApp, UserAppsResponse, UserItem } from "../types";
import { errorMessage } from "../utils";
import { Drawer } from "./Drawer";
import { Badge } from "./Badge";
import { useToast } from "./Toast";

interface UserAppsDrawerProps {
  user: UserItem;
  onClose: () => void;
  onSaved: () => void;
}

export function UserAppsDrawer({ user, onClose, onSaved }: UserAppsDrawerProps) {
  const { toast } = useToast();
  const [data, setData] = useState<UserAppsResponse | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<UserAppsResponse>(`/api/patrol/users/${user.id}/apps`);
      setData(res);
      setSelected(
        new Set(res.apps.filter((app) => !app.is_system && app.granted).map((app) => app.id)),
      );
    } catch (err) {
      setError(errorMessage(err, "加载应用权限失败"));
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const readOnly = data?.system ?? true;

  const normalApps = useMemo(() => data?.apps.filter((app) => !app.is_system) ?? [], [data]);
  const systemApps = useMemo(() => data?.apps.filter((app) => app.is_system) ?? [], [data]);

  const toggle = (appId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelected(new Set(normalApps.map((app) => app.id)));
  };

  const clearAll = () => {
    setSelected(new Set());
  };

  const isChecked = (app: UserApp): boolean => {
    if (readOnly || app.is_system) return app.granted;
    return selected.has(app.id);
  };

  const save = async () => {
    if (!data || readOnly) return;
    setSaving(true);
    try {
      await apiFetch(`/api/patrol/users/${user.id}/apps`, {
        method: "PUT",
        body: { app_ids: Array.from(selected) },
        stepUp: true,
      });
      toast("应用权限已保存", "success");
      onSaved();
      onClose();
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "保存应用权限失败"), "error");
      }
    } finally {
      setSaving(false);
    }
  };

  const renderAppRow = (app: UserApp) => {
    const checked = isChecked(app);
    const disabled = readOnly || app.is_system || saving;
    return (
      <label key={app.id} className={`app-check-item ${disabled ? "readonly" : ""}`}>
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={() => toggle(app.id)}
        />
        <span className="app-check-main">
          <span className="app-check-name">{app.name}</span>
          <span className="app-check-id mono">{app.id}</span>
        </span>
        <span className="app-check-tags">
          {app.is_system && <Badge tone="info">系统</Badge>}
          {app.enabled ? (
            <Badge tone="success">已启用</Badge>
          ) : (
            <Badge tone="muted">已停用</Badge>
          )}
          {app.default_accessible && <Badge tone="warning">默认开放</Badge>}
        </span>
      </label>
    );
  };

  return (
    <Drawer
      title={`应用权限 · ${user.username}`}
      subtitle={user.name || user.username}
      onClose={saving ? () => undefined : onClose}
      width={560}
      footer={
        readOnly ? (
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void save()}
              disabled={saving || loading || !data}
            >
              {saving ? "保存中…" : "保存授权"}
            </button>
          </>
        )
      }
    >
      {loading && !data && <div className="loading">加载中…</div>}
      {error && (
        <div className="alert alert-error">
          {error}
          <button type="button" className="btn btn-sm" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}
      {data && (
        <>
          {readOnly && (
            <div className="alert alert-info">
              系统账号（admin）的应用授权由命令行维护，此处仅可查看，不可修改。
            </div>
          )}

          <div className="drawer-section-head">
            <h3>非系统应用</h3>
            {!readOnly && (
              <div className="drawer-section-actions">
                <button type="button" className="btn btn-sm" onClick={selectAll} disabled={saving}>
                  全选
                </button>
                <button type="button" className="btn btn-sm" onClick={clearAll} disabled={saving}>
                  清空
                </button>
              </div>
            )}
          </div>
          {normalApps.length === 0 ? (
            <div className="empty">暂无普通应用</div>
          ) : (
            <div className="app-check-list">{normalApps.map(renderAppRow)}</div>
          )}

          {systemApps.length > 0 && (
            <>
              <div className="drawer-section-head">
                <h3>系统应用（只读）</h3>
              </div>
              <p className="muted small">系统应用不通过用户授权界面分配，仅 admin 用户自动拥有。</p>
              <div className="app-check-list">{systemApps.map(renderAppRow)}</div>
            </>
          )}
        </>
      )}
    </Drawer>
  );
}
