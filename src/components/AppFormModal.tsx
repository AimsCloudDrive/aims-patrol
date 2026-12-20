import { useState, type FormEvent } from "react";
import { apiFetch } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { AppItem, ClientType } from "../types";
import { errorMessage } from "../utils";
import { Modal } from "./Modal";

interface AppFormModalProps {
  /** null 表示新建 */
  app: AppItem | null;
  onClose: () => void;
  onSaved: (secret: string | null) => void;
}

export function AppFormModal({ app, onClose, onSaved }: AppFormModalProps) {
  const isEdit = app !== null;
  const [name, setName] = useState(app?.name ?? "");
  const [homeUrl, setHomeUrl] = useState(app?.home_url ?? "");
  const [redirectText, setRedirectText] = useState((app?.redirect_uris ?? []).join("\n"));
  const [clientType, setClientType] = useState<ClientType>(app?.client_type ?? "confidential");
  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [defaultAccessible, setDefaultAccessible] = useState(app?.default_accessible ?? false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const uris = redirectText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (!trimmedName) {
      setError("请输入应用名称");
      return;
    }
    if (uris.length === 0) {
      setError("请至少填写一个回调地址");
      return;
    }
    if (uris.length > 10) {
      setError("回调地址最多 10 个");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (app) {
        await apiFetch<AppItem>(`/api/patrol/apps/${app.id}`, {
          method: "PATCH",
          body: {
            name: trimmedName,
            home_url: homeUrl.trim(),
            redirect_uris: uris,
            default_accessible: defaultAccessible,
            enabled,
          },
        });
        onSaved(null);
      } else {
        const res = await apiFetch<{ app: AppItem; client_secret: string | null }>(
          "/api/patrol/apps",
          {
            method: "POST",
            body: {
              name: trimmedName,
              home_url: homeUrl.trim(),
              redirect_uris: uris,
              default_accessible: defaultAccessible,
              enabled,
              client_type: clientType,
            },
          },
        );
        onSaved(res.client_secret || null);
      }
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        setError(errorMessage(err, "保存应用失败"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `编辑应用 · ${app.name}` : "新建应用"}
      onClose={busy ? () => undefined : onClose}
      closable={!busy}
      width={580}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" form="app-form" className="btn btn-primary" disabled={busy}>
            {busy ? "保存中…" : isEdit ? "保存修改" : "创建应用"}
          </button>
        </>
      }
    >
      <form id="app-form" className="form-stack" onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor="app-name">
            应用名称 <span className="required">*</span>
          </label>
          <input
            id="app-name"
            className="input"
            value={name}
            maxLength={64}
            placeholder="例如：Trae 签到"
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
        </div>

        <div className="field">
          <label htmlFor="app-home">入口地址（home_url）</label>
          <input
            id="app-home"
            className="input"
            value={homeUrl}
            placeholder="https://example.com"
            onChange={(event) => setHomeUrl(event.target.value)}
            disabled={busy}
          />
          <span className="field-hint">用户从门户点击应用后跳转的地址，可留空。</span>
        </div>

        <div className="field">
          <label htmlFor="app-redirects">
            回调地址（redirect_uris） <span className="required">*</span>
          </label>
          <textarea
            id="app-redirects"
            className="textarea"
            rows={4}
            value={redirectText}
            placeholder={"每行一个回调地址，例如：\nhttps://example.com/auth/callback"}
            onChange={(event) => setRedirectText(event.target.value)}
            disabled={busy}
          />
          <span className="field-hint">每行一个 http/https 绝对地址，1-10 个，不能包含 fragment。</span>
        </div>

        {!isEdit && (
          <div className="field">
            <label htmlFor="app-type">客户端类型</label>
            <select
              id="app-type"
              className="select"
              value={clientType}
              onChange={(event) => setClientType(event.target.value as ClientType)}
              disabled={busy}
            >
              <option value="confidential">confidential（服务端应用，有 client_secret）</option>
              <option value="public">public（浏览器 SPA，无 client_secret，强制 PKCE）</option>
            </select>
            <span className="field-hint">客户端类型创建后不可修改。</span>
          </div>
        )}

        <div className="form-checks">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              disabled={busy}
            />
            <span>启用应用</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={defaultAccessible}
              onChange={(event) => setDefaultAccessible(event.target.checked)}
              disabled={busy}
            />
            <span>新注册用户默认开放</span>
          </label>
        </div>
        <p className="muted small">修改“新注册用户默认开放”只影响之后注册的新用户，不会回溯已有用户授权。</p>

        {error && <div className="form-error">{error}</div>}
      </form>
    </Modal>
  );
}
