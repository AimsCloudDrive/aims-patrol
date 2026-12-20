import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { apiFetch, apiGet } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { AppItem, AuditLogItem, Paged } from "../types";
import { datetimeLocalToMs, errorMessage, formatTime, shortId } from "../utils";
import { OutcomeBadge } from "../components/Badge";
import { AuditDetailDrawer } from "../components/AuditDetail";
import { Pagination } from "../components/Pagination";
import { useToast } from "../components/Toast";

interface AuditFilters {
  app_id: string;
  actor_id: string;
  action: string;
  outcome: string;
  from: string;
  to: string;
  query: string;
}

const EMPTY_FILTERS: AuditFilters = {
  app_id: "",
  actor_id: "",
  action: "",
  outcome: "",
  from: "",
  to: "",
  query: "",
};

function toQuery(
  filters: AuditFilters,
  paging?: { page: number; pageSize: number },
): Record<string, string | number | undefined> {
  return {
    app_id: filters.app_id || undefined,
    actor_id: filters.actor_id.trim() || undefined,
    action: filters.action.trim() || undefined,
    outcome: filters.outcome || undefined,
    from: datetimeLocalToMs(filters.from),
    to: datetimeLocalToMs(filters.to),
    query: filters.query.trim() || undefined,
    page: paging?.page,
    page_size: paging?.pageSize,
  };
}

export function AuditLogsPage() {
  const { toast } = useToast();
  const [form, setForm] = useState<AuditFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [tick, setTick] = useState(0);

  const [data, setData] = useState<Paged<AuditLogItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [apps, setApps] = useState<AppItem[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    apiGet<AppItem[]>("/api/patrol/apps")
      .then(setApps)
      .catch(() => {
        // 应用筛选下拉加载失败不影响主列表
      });
  }, []);

  const appOptions = useMemo(() => {
    const options: { id: string; label: string }[] = [{ id: "sso", label: "sso（门户认证与 OAuth）" }];
    for (const app of apps) {
      options.push({ id: app.id, label: `${app.name}（${app.id}）` });
    }
    return options;
  }, [apps]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiGet<Paged<AuditLogItem>>(
        "/api/patrol/audit-logs",
        toQuery(applied, { page, pageSize }),
      );
      setData(res);
    } catch (err) {
      setError(errorMessage(err, "加载审计日志失败"));
    } finally {
      setLoading(false);
    }
  }, [applied, page, pageSize, tick]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateForm = (key: keyof AuditFilters, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setApplied({ ...form });
    setTick((value) => value + 1);
  };

  const resetSearch = () => {
    setForm(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
    setTick((value) => value + 1);
  };

  const changePageSize = (next: number) => {
    setPage(1);
    setPageSize(next);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await apiFetch<Blob>("/api/patrol/audit-logs/export", {
        method: "GET",
        query: toQuery(applied),
        responseType: "blob",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const stamp = new Date()
        .toISOString()
        .slice(0, 19)
        .replace(/[:T]/g, "-");
      link.href = url;
      link.download = `audit-logs-${stamp}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("已导出当前筛选条件下的审计日志", "success");
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "导出审计日志失败"), "error");
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>审计日志</h1>
          <p className="page-desc">统一审计事件查询、详情查看与 CSV 导出（导出操作本身也会记录审计）</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            {loading ? "刷新中…" : "刷新"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void exportCsv()}
            disabled={exporting}
          >
            {exporting ? "导出中…" : "导出 CSV"}
          </button>
        </div>
      </div>

      <form className="card filter-panel" onSubmit={submitSearch}>
        <div className="filter-grid">
          <div className="field">
            <label htmlFor="audit-app">应用</label>
            <select
              id="audit-app"
              className="select"
              value={form.app_id}
              onChange={(event) => updateForm("app_id", event.target.value)}
            >
              <option value="">全部应用</option>
              {appOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="audit-actor">操作者 ID（actor_id）</label>
            <input
              id="audit-actor"
              className="input"
              value={form.actor_id}
              placeholder="用户 sub"
              onChange={(event) => updateForm("actor_id", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="audit-action">动作</label>
            <input
              id="audit-action"
              className="input"
              value={form.action}
              placeholder="如 auth.login.failure"
              onChange={(event) => updateForm("action", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="audit-outcome">结果</label>
            <select
              id="audit-outcome"
              className="select"
              value={form.outcome}
              onChange={(event) => updateForm("outcome", event.target.value)}
            >
              <option value="">全部结果</option>
              <option value="success">success（成功）</option>
              <option value="failure">failure（失败）</option>
              <option value="denied">denied（拒绝）</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="audit-from">开始时间</label>
            <input
              id="audit-from"
              type="datetime-local"
              className="input"
              value={form.from}
              onChange={(event) => updateForm("from", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="audit-to">结束时间</label>
            <input
              id="audit-to"
              type="datetime-local"
              className="input"
              value={form.to}
              onChange={(event) => updateForm("to", event.target.value)}
            />
          </div>
          <div className="field field-grow">
            <label htmlFor="audit-query">关键词</label>
            <input
              id="audit-query"
              className="input"
              value={form.query}
              placeholder="动作 / 目标 / 操作者账号"
              onChange={(event) => updateForm("query", event.target.value)}
            />
          </div>
        </div>
        <div className="filter-actions">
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
        <div className="card-head">
          <h2>事件列表</h2>
          <div className="card-head-actions">
            <label htmlFor="audit-page-size" className="muted small">
              每页
            </label>
            <select
              id="audit-page-size"
              className="select select-sm"
              value={pageSize}
              onChange={(event) => changePageSize(Number(event.target.value))}
            >
              <option value={20}>20 条</option>
              <option value={50}>50 条</option>
              <option value={100}>100 条</option>
            </select>
          </div>
        </div>

        {loading && !data ? (
          <div className="loading">加载中…</div>
        ) : data && data.items.length === 0 ? (
          <div className="empty">没有符合条件的审计事件</div>
        ) : data ? (
          <>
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
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((log) => (
                    <tr key={log._id} className="clickable" onClick={() => setSelectedLog(log)}>
                      <td className="nowrap">{formatTime(log.occurred_at)}</td>
                      <td>{log.app_id}</td>
                      <td>
                        {log.actor_username || (
                          <span className="mono small" title={log.actor_id || undefined}>
                            {log.actor_id ? shortId(log.actor_id, 8, 4) : log.actor_type}
                          </span>
                        )}
                      </td>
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
                      <td className="mono small">{log.ip || "—"}</td>
                    </tr>
                  ))}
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

      {selectedLog && <AuditDetailDrawer log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}
