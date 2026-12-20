import type { ReactNode } from "react";
import type { AuditLogItem } from "../types";
import { formatTime } from "../utils";
import { Drawer } from "./Drawer";
import { OutcomeBadge } from "./Badge";

function Row({
  label,
  value,
  mono = false,
  small = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  small?: boolean;
}) {
  const className = [mono ? "mono" : "", small ? "small" : ""].filter(Boolean).join(" ");
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd className={className || undefined}>{value}</dd>
    </div>
  );
}

export function AuditDetailDrawer({ log, onClose }: { log: AuditLogItem; onClose: () => void }) {
  let detailText = "—";
  if (log.detail !== null && log.detail !== undefined) {
    if (typeof log.detail === "string") {
      detailText = log.detail;
    } else {
      try {
        detailText = JSON.stringify(log.detail, null, 2);
      } catch {
        detailText = String(log.detail);
      }
    }
  }

  return (
    <Drawer title="审计事件详情" subtitle={log.action} onClose={onClose} width={580}>
      <dl className="detail-list">
        <Row label="_id" value={<span className="mono">{log._id}</span>} />
        <Row label="event_id" value={<span className="mono">{log.event_id}</span>} />
        <Row label="应用（app_id）" value={log.app_id} />
        <Row label="操作者类型" value={log.actor_type} />
        <Row label="操作者 ID" value={log.actor_id || "—"} mono />
        <Row label="操作者账号" value={log.actor_username || "—"} />
        <Row label="动作" value={<code className="mono">{log.action}</code>} />
        <Row label="目标类型" value={log.target_type || "—"} />
        <Row label="目标 ID" value={log.target_id || "—"} mono />
        <Row label="结果" value={<OutcomeBadge outcome={log.outcome} />} />
        <Row
          label="发生时间"
          value={`${formatTime(log.occurred_at)}（${log.occurred_at}）`}
        />
        <Row
          label="接收时间"
          value={`${formatTime(log.received_at)}（${log.received_at}）`}
        />
        <Row label="IP" value={log.ip || "—"} mono />
        <Row label="请求 ID" value={log.request_id || "—"} mono />
        <Row label="User-Agent" value={log.user_agent || "—"} small />
      </dl>
      <div className="detail-block">
        <h3>detail</h3>
        <pre className="code-block">{detailText}</pre>
      </div>
    </Drawer>
  );
}
