export interface AuthUser {
  sub: string;
  username: string;
  email: string;
  name: string;
  email_verified: boolean;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface OverviewData {
  users: { total: number; disabled: number };
  apps: { total: number; enabled: number };
  grants: number;
  active_sessions: number;
  pending_requests: number;
  login_failures_24h: number;
  recent_audit: AuditLogItem[];
  app_activity: AppActivity[];
}

export interface AppActivity {
  id: string;
  name: string;
  enabled: boolean;
  is_system: boolean;
  grant_count: number;
  last_audit_at: number | null;
}

export interface UserItem {
  id: string;
  username: string;
  email: string;
  name: string;
  disabled: boolean;
  email_verified: boolean;
  created_at: number;
  updated_at: number;
  last_login_at: number | null;
  app_count: number;
  system: boolean;
}

export interface UserApp {
  id: string;
  name: string;
  enabled: boolean;
  default_accessible: boolean;
  is_system: boolean;
  granted: boolean;
}

export interface UserAppsResponse {
  user_id: string;
  system: boolean;
  apps: UserApp[];
}

export interface SessionItem {
  id: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  ip: string | null;
  user_agent: string | null;
  current: boolean;
}

export type ClientType = "confidential" | "public";

export interface AppItem {
  id: string;
  name: string;
  client_type: ClientType;
  redirect_uris: string[];
  home_url: string | null;
  enabled: boolean;
  default_accessible: boolean;
  is_system: boolean;
  created_at: number;
  updated_at: number;
  grant_count: number;
  last_audit_at: number | null;
}

export type AccessRequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface AccessRequestItem {
  id: string;
  user_id: string;
  username: string | null;
  app_id: string;
  app_name: string | null;
  status: AccessRequestStatus | string;
  reason: string | null;
  review_note: string | null;
  created_at: number;
  reviewed_at: number | null;
}

export interface AuditLogItem {
  _id: string;
  event_id: string;
  app_id: string;
  actor_type: string;
  actor_id: string | null;
  actor_username: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  outcome: string;
  detail: unknown;
  request_id: string | null;
  ip: string | null;
  user_agent: string | null;
  occurred_at: number;
  received_at: number;
}

export interface SettingsData {
  registration_enabled: boolean;
  audit_retention_days: number;
}

export interface StepUpResponse {
  step_up_token: string;
  expires_in: number;
}
