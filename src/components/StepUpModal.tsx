import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "../api/client";
import type { StepUpResponse } from "../types";
import { Modal } from "./Modal";

interface StepUpModalProps {
  message: string;
  onCancel: () => void;
  onSuccess: (token: string, expiresIn: number) => void;
}

export function StepUpModal({ message, onCancel, onSuccess }: StepUpModalProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) {
      setError("请输入当前账号密码");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch<StepUpResponse>("/api/patrol/step-up", {
        method: "POST",
        body: { password },
        skipStepUp: true,
      });
      onSuccess(res.step_up_token, res.expires_in);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "验证失败，请重试");
      }
      setBusy(false);
    }
  };

  return (
    <Modal
      title="二次验证"
      onClose={busy ? () => undefined : onCancel}
      closable={!busy}
      width={440}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button type="submit" form="step-up-form" className="btn btn-primary" disabled={busy}>
            {busy ? "验证中…" : "验证并继续"}
          </button>
        </>
      }
    >
      <form id="step-up-form" onSubmit={(event) => void submit(event)}>
        <p className="confirm-message">{message}</p>
        <div className="field">
          <label htmlFor="step-up-password">当前账号密码</label>
          <input
            id="step-up-password"
            ref={inputRef}
            type="password"
            className="input"
            value={password}
            autoComplete="current-password"
            placeholder="请输入当前登录账号的密码"
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
          />
        </div>
        {error && <div className="form-error">{error}</div>}
        <p className="muted small">验证通过后 5 分钟内无需重复验证，仅对当前会话有效。</p>
      </form>
    </Modal>
  );
}
