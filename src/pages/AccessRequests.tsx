import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { AccessRequestItem } from "../types";
import { errorMessage, formatTime } from "../utils";
import { RequestStatusBadge } from "../components/Badge";
import { ConfirmModal } from "../components/ConfirmModal";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toast";

type StatusFilter = "pending" | "approved" | "rejected" | "all";

const TABS: { value: StatusFilter; label: string }[] = [
  { value: "pending", label: "待处理" },
  { value: "approved", label: "已批准" },
  { value: "rejected", label: "已拒绝" },
  { value: "all", label: "全部" },
];

export function AccessRequestsPage() {
  const { toast } = useToast();
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [items, setItems] = useState<AccessRequestItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  const [approveTarget, setApproveTarget] = useState<AccessRequestItem | null>(null);
  const [approveBusy, setApproveBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<AccessRequestItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiGet<AccessRequestItem[]>("/api/patrol/access-requests", {
        status,
      });
      setItems(res);
    } catch (err) {
      setError(errorMessage(err, "加载访问申请失败"));
    } finally {
      setLoading(false);
    }
  }, [status, tick]);

  useEffect(() => {
    void load();
  }, [load]);

  const reload = () => setTick((value) => value + 1);

  const confirmApprove = async () => {
    if (!approveTarget) return;
    setApproveBusy(true);
    try {
      await apiPost(`/api/patrol/access-requests/${approveTarget.id}/approve`);
      toast("已批准访问申请", "success");
      setApproveTarget(null);
      await load();
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "批准失败"), "error");
      }
      setApproveTarget(null);
    } finally {
      setApproveBusy(false);
    }
  };

  const openReject = (item: AccessRequestItem) => {
    setRejectTarget(item);
    setRejectNote("");
    setRejectError("");
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    setRejectBusy(true);
    setRejectError("");
    try {
      await apiPost(`/api/patrol/access-requests/${rejectTarget.id}/reject`, {
        note: rejectNote.trim(),
      });
      toast("已拒绝访问申请", "success");
      setRejectTarget(null);
      await load();
    } catch (err) {
      if (err instanceof StepUpCancelledError) {
        setRejectTarget(null);
      } else {
        setRejectError(errorMessage(err, "拒绝失败"));
      }
    } finally {
      setRejectBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>访问申请</h1>
          <p className="page-desc">审批用户提交的应用访问申请，批准后自动写入应用授权</p>
        </div>
        <button type="button" className="btn" onClick={reload} disabled={loading}>
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>

      <div className="tabs" role="tablist" aria-label="申请状态筛选">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            className={`tab ${status === tab.value ? "active" : ""}`}
            onClick={() => setStatus(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="card">
        {loading && !items ? (
          <div className="loading">加载中…</div>
        ) : items && items.length === 0 ? (
          <div className="empty">当前筛选条件下没有访问申请</div>
        ) : items ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>申请人</th>
                  <th>应用</th>
                  <th>状态</th>
                  <th>申请说明</th>
                  <th>审批备注</th>
                  <th>申请时间</th>
                  <th>处理时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="cell-main">
                        <span className="strong">{item.username || "未知用户"}</span>
                      </div>
                      <div className="cell-sub mono">{item.user_id}</div>
                    </td>
                    <td>
                      <div className="cell-main">
                        <span className="strong">{item.app_name || "未知应用"}</span>
                      </div>
                      <div className="cell-sub mono">{item.app_id}</div>
                    </td>
                    <td>
                      <RequestStatusBadge status={item.status} />
                    </td>
                    <td className="cell-text">{item.reason || <span className="muted">—</span>}</td>
                    <td className="cell-text">
                      {item.review_note || <span className="muted">—</span>}
                    </td>
                    <td className="nowrap">{formatTime(item.created_at)}</td>
                    <td className="nowrap">
                      {item.reviewed_at ? (
                        formatTime(item.reviewed_at)
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {item.status === "pending" ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => setApproveTarget(item)}
                          >
                            批准
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => openReject(item)}
                          >
                            拒绝
                          </button>
                        </div>
                      ) : (
                        <span className="muted small">已处理</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {approveTarget && (
        <ConfirmModal
          title="批准访问申请"
          message={`确认批准用户「${approveTarget.username || approveTarget.user_id}」访问应用「${
            approveTarget.app_name || approveTarget.app_id
          }」？批准后将自动写入应用授权并记录审计。`}
          confirmText="批准"
          busy={approveBusy}
          onConfirm={() => void confirmApprove()}
          onCancel={() => setApproveTarget(null)}
        />
      )}

      {rejectTarget && (
        <Modal
          title="拒绝访问申请"
          onClose={rejectBusy ? () => undefined : () => setRejectTarget(null)}
          closable={!rejectBusy}
          width={480}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setRejectTarget(null)}
                disabled={rejectBusy}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void submitReject()}
                disabled={rejectBusy}
              >
                {rejectBusy ? "提交中…" : "确认拒绝"}
              </button>
            </>
          }
        >
          <p className="confirm-message">
            拒绝用户「{rejectTarget.username || rejectTarget.user_id}」访问应用「
            {rejectTarget.app_name || rejectTarget.app_id}」的申请。
          </p>
          <div className="field">
            <label htmlFor="reject-note">审批备注（可选，最多 300 字）</label>
            <textarea
              id="reject-note"
              className="textarea"
              rows={3}
              maxLength={300}
              value={rejectNote}
              placeholder="填写拒绝原因，方便申请人了解"
              onChange={(event) => setRejectNote(event.target.value)}
              disabled={rejectBusy}
            />
          </div>
          {rejectError && <div className="form-error">{rejectError}</div>}
        </Modal>
      )}
    </div>
  );
}
