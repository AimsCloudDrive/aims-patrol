import { useState } from "react";
import { Modal } from "./Modal";

interface SecretModalProps {
  title: string;
  secret: string;
  onClose: () => void;
}

export function SecretModal({ title, secret, onClose }: SecretModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setCopyError("");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("复制失败，请手动选择并复制");
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width={560}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          我已保存，关闭
        </button>
      }
    >
      <div className="alert alert-warning">
        client_secret 仅显示一次，关闭后将无法再次查看。请立即复制并妥善保存。
      </div>
      <div className="secret-box">
        <code className="secret-value">{secret}</code>
      </div>
      <div className="secret-actions">
        <button type="button" className="btn btn-sm" onClick={() => void copy()}>
          {copied ? "已复制" : "复制密钥"}
        </button>
        {copyError && <span className="form-error">{copyError}</span>}
      </div>
    </Modal>
  );
}
