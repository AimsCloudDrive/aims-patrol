import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { SessionItem, UserItem } from "../types";
import { errorMessage, formatTime } from "../utils";
import { Drawer } from "./Drawer";
import { Badge } from "./Badge";
import { ConfirmModal } from "./ConfirmModal";
import { useToast } from "./Toast";

export function UserSessionsDrawer({ user, onClose }: { user: UserItem; onClose: () => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<SessionItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);
  const [confirmSession, setConfirmSession] = useState<SessionItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await apiFetch<SessionItem[]>(`/api/patrol/users/${user.id}/sessions`));
    } catch (err) {
      setError(errorMessage(err, "加载会话失败"));
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async () => {
    if (!confirmSession) return;
    const sessionId = confirmSession.id;
    setRevoking(sessionId);
    try {
      await apiFetch(`/api/patrol/sessions/${sessionId}`, { method: "DELETE" });
      toast("会话已下线", "success");
      setConfirmSession(null);
      await load();
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "下线会话失败"), "error");
      }
    } finally {
      setRevoking(null);
    }
  };

  return (
    <>
      <Drawer
        title={`会话列表 · ${user.username}`}
        subtitle="查看并下线该用户的登录会话"
        onClose={onClose}
        width={560}
        footer={
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        }
      >
        {loading && !items && <div className="loading">加载中…</div>}
        {error && (
          <div className="alert alert-error">
            {error}
            <button type="button" className="btn btn-sm" onClick={() => void load()}>
              重试
            </button>
          </div>
        )}
        {items && items.length === 0 && <div className="empty">该用户当前没有会话</div>}
        {items && items.length > 0 && (
          <div className="session-list">
            {items.map((session) => {
              const expired = session.expires_at <= Date.now();
              return (
                <div key={session.id} className="session-card">
                  <div className="session-head">
                    <span className="mono small" title={session.id}>
                      {session.id}
                    </span>
                    <span className="session-tags">
                      {session.current && <Badge tone="info">当前会话</Badge>}
                      {expired ? (
                        <Badge tone="muted">已过期</Badge>
                      ) : (
                        <Badge tone="success">活跃</Badge>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={revoking === session.id}
                        onClick={() => setConfirmSession(session)}
                      >
                        {revoking === session.id ? "处理中…" : "下线"}
                      </button>
                    </span>
                  </div>
                  <div className="session-meta">
                    <span>
                      <em>IP</em>
                      {session.ip || "—"}
                    </span>
                    <span>
                      <em>创建时间</em>
                      {formatTime(session.created_at)}
                    </span>
                    <span>
                      <em>最近活跃</em>
                      {formatTime(session.last_seen_at)}
                    </span>
                    <span>
                      <em>过期时间</em>
                      {formatTime(session.expires_at)}
                    </span>
                  </div>
                  <div className="session-ua">{session.user_agent || "未知 User-Agent"}</div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      {confirmSession && (
        <ConfirmModal
          title="下线会话"
          message={
            confirmSession.current
              ? "这是当前正在使用的会话，下线后当前登录也会失效，需要重新登录。确认继续？"
              : "确认下线该会话？该会话关联的刷新令牌也会一并撤销。"
          }
          confirmText="确认下线"
          danger
          busy={revoking === confirmSession.id}
          onConfirm={() => void revoke()}
          onCancel={() => setConfirmSession(null)}
        />
      )}
    </>
  );
}
