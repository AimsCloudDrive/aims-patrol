import { useCallback, useEffect, useState } from "react";
import { apiGet } from "../api/client";
import type { AuditLogItem, OverviewData } from "../types";
import { errorMessage, formatTime } from "../utils";
import { Badge, OutcomeBadge } from "../components/Badge";
import { AuditDetailDrawer } from "../components/AuditDetail";

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "default" | "warning" | "danger";
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value.toLocaleString("zh-CN")}</div>
      <div className="stat-hint">{hint}</div>
    </div>
  );
}

export function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiGet<OverviewData>("/api/patrol/overview"));
    } catch (err) {
      setError(errorMessage(err, "加载概览失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>概览</h1>
          <p className="page-desc">门户运行状态、授权规模与近期活动摘要</p>
        </div>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && !data && <div className="loading">加载中…</div>}

      {data && (
        <>
          <div className="stat-grid">
            <StatCard
              label="用户总数"
              value={data.users.total}
              hint={`其中已禁用 ${data.users.disabled} 个`}
            />
            <StatCard
              label="应用总数"
              value={data.apps.total}
              hint={`其中已启用 ${data.apps.enabled} 个`}
            />
            <StatCard label="授权关系" value={data.grants} hint="用户与应用授权总数" />
            <StatCard label="活跃会话" value={data.active_sessions} hint="当前未过期的门户会话" />
            <StatCard
              label="待处理访问申请"
              value={data.pending_requests}
              hint="等待审批的访问申请"
              tone={data.pending_requests > 0 ? "warning" : "default"}
            />
            <StatCard
              label="24 小时登录失败"
              value={data.login_failures_24h}
              hint="auth.login.failure 事件数"
              tone={data.login_failures_24h > 0 ? "danger" : "default"}
            />
          </div>

          <section className="card">
            <div className="card-head">
              <h2>最近审计</h2>
              <span className="muted small">最近 10 条事件，点击行查看详情</span>
            </div>
            {data.recent_audit.length === 0 ? (
              <div className="empty">暂无审计记录</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>应用</th>
                      <th>操作者</th>
                      <th>动作</th>
                      <th>对象</th>
                      <th>结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent_audit.map((log) => (
                      <tr
                        key={log._id}
                        className="clickable"
                        onClick={() => setSelectedLog(log)}
                      >
                        <td className="nowrap">{formatTime(log.occurred_at)}</td>
                        <td>{log.app_id}</td>
                        <td>{log.actor_username || log.actor_id || log.actor_type}</td>
                        <td>
                          <code className="mono">{log.action}</code>
                        </td>
                        <td>
                          {log.target_type
                            ? `${log.target_type}${log.target_id ? `:${log.target_id}` : ""}`
                            : "—"}
                        </td>
                        <td>
                          <OutcomeBadge outcome={log.outcome} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>应用活动</h2>
              <span className="muted small">各应用授权人数与最近审计上报时间</span>
            </div>
            {data.app_activity.length === 0 ? (
              <div className="empty">暂无应用</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>应用</th>
                      <th>client_id</th>
                      <th>状态</th>
                      <th>类型</th>
                      <th>授权人数</th>
                      <th>最近上报时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.app_activity.map((app) => (
                      <tr key={app.id}>
                        <td className="strong">{app.name}</td>
                        <td className="mono">{app.id}</td>
                        <td>
                          {app.enabled ? (
                            <Badge tone="success">已启用</Badge>
                          ) : (
                            <Badge tone="muted">已停用</Badge>
                          )}
                        </td>
                        <td>
                          {app.is_system ? <Badge tone="info">系统应用</Badge> : "普通应用"}
                        </td>
                        <td>{app.grant_count}</td>
                        <td>
                          {app.last_audit_at ? (
                            formatTime(app.last_audit_at)
                          ) : (
                            <span className="muted">暂无上报</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {selectedLog && <AuditDetailDrawer log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}
