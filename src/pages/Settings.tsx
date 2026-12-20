import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPatch } from "../api/client";
import { StepUpCancelledError } from "../auth/stepUp";
import type { SettingsData } from "../types";
import { errorMessage } from "../utils";
import { useToast } from "../components/Toast";

export function SettingsPage() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSettings(await apiGet<SettingsData>("/api/patrol/settings"));
    } catch (err) {
      setError(errorMessage(err, "加载设置失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateRegistration = async (next: boolean) => {
    setSaving(true);
    try {
      const res = await apiPatch<SettingsData>(
        "/api/patrol/settings",
        { registration_enabled: next },
        { stepUp: true },
      );
      setSettings(res);
      toast(next ? "已开启公开注册" : "已关闭公开注册", "success");
    } catch (err) {
      if (!(err instanceof StepUpCancelledError)) {
        toast(errorMessage(err, "修改注册开关失败"), "error");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>设置</h1>
          <p className="page-desc">门户系统级配置。修改注册开关属于高风险操作，需要二次验证</p>
        </div>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && !settings && <div className="loading">加载中…</div>}

      {settings && (
        <div className="settings-grid">
          <section className="card setting-card">
            <div className="setting-main">
              <h2>公开注册</h2>
              <p className="muted">
                控制门户是否允许新用户自行注册。关闭后，登录页将无法创建新账号，已有账号登录不受影响。
              </p>
              <p className="muted small">切换该开关需要输入当前账号密码完成二次验证。</p>
            </div>
            <div className="setting-control">
              <span className={`setting-state ${settings.registration_enabled ? "on" : ""}`}>
                {settings.registration_enabled ? "已开启" : "已关闭"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.registration_enabled}
                aria-label="公开注册开关"
                className={`switch ${settings.registration_enabled ? "on" : ""}`}
                disabled={saving}
                onClick={() => void updateRegistration(!settings.registration_enabled)}
              >
                <span className="switch-knob" />
              </button>
            </div>
          </section>

          <section className="card setting-card">
            <div className="setting-main">
              <h2>审计日志保留期</h2>
              <p className="muted">
                审计日志按保留天数自动过期清理，由服务端环境变量 AUDIT_RETENTION_DAYS 控制，此处只读展示。
              </p>
            </div>
            <div className="setting-control">
              <span className="setting-retention">
                <strong>{settings.audit_retention_days}</strong> 天
              </span>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
