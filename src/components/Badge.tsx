import type { ReactNode } from "react";

type Tone = "success" | "danger" | "warning" | "info" | "muted";

export function Badge({ tone = "muted", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function OutcomeBadge({ outcome }: { outcome: string }) {
  const tone: Tone =
    outcome === "success"
      ? "success"
      : outcome === "denied"
        ? "warning"
        : outcome === "failure"
          ? "danger"
          : "muted";
  const label =
    outcome === "success"
      ? "成功"
      : outcome === "denied"
        ? "拒绝"
        : outcome === "failure"
          ? "失败"
          : outcome;
  return <Badge tone={tone}>{label}</Badge>;
}

export function RequestStatusBadge({ status }: { status: string }) {
  if (status === "pending") return <Badge tone="warning">待处理</Badge>;
  if (status === "approved") return <Badge tone="success">已批准</Badge>;
  if (status === "rejected") return <Badge tone="danger">已拒绝</Badge>;
  if (status === "cancelled") return <Badge tone="muted">已取消</Badge>;
  return <Badge tone="muted">{status}</Badge>;
}
