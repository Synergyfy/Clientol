"use client";

import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  AUTH_MODE_OPTIONS,
  SECURITY_MODE_OPTIONS,
  type SenderAccount,
  type SenderAccountCreate,
  type SenderAccountTestResult,
  type SenderConnectionStatus,
  type SmtpAuthMode,
  type SmtpSecurityMode,
} from "@/lib/sender-account-types";
import {
  canManageSenderAccounts,
  canReadSenderAccounts,
  canTestSenderAccounts,
} from "@/lib/permissions";

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

const CONNECTION_STYLES: Record<SenderConnectionStatus, string> = {
  pending_configuration: "bg-error-container/30 text-error",
  untested: "bg-surface-container-high text-on-surface-variant",
  connected: "bg-secondary-container text-on-secondary-container",
  failed: "bg-error-container/40 text-error",
};

const EMPTY_CREATE: SenderAccountCreate = {
  name: "",
  smtp_host: "",
  smtp_port: 587,
  security_mode: "starttls",
  auth_mode: "password",
  username: "",
  password: "",
  from_email: "",
  from_name: "",
  reply_to_email: "",
};

function connectionLabel(status: SenderConnectionStatus): string {
  if (status === "pending_configuration") return "Pending configuration";
  if (status === "connected") return "Connected";
  if (status === "failed") return "Failed";
  return "Untested";
}

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function SenderAccountsManager() {
  const { api, workspace } = useWorkspace();
  const canRead = canReadSenderAccounts(workspace?.role);
  const canManage = canManageSenderAccounts(workspace?.role);
  const canTest = canTestSenderAccounts(workspace?.role);

  const [accounts, setAccounts] = useState<SenderAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<SenderAccountCreate>({
    ...EMPTY_CREATE,
  });
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<SenderAccountCreate>({
    ...EMPTY_CREATE,
  });
  const [credentialsId, setCredentialsId] = useState<string | null>(null);
  const [credentialPassword, setCredentialPassword] = useState("");
  const [testResults, setTestResults] = useState<
    Record<string, SenderAccountTestResult>
  >({});

  const load = useCallback(async () => {
    if (!workspace || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<SenderAccount[]>(
        `/workspaces/${workspace.id}/sender-accounts`
      );
      setAccounts(result);
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load sender accounts.")
      );
    } finally {
      setLoading(false);
    }
  }, [api, canRead, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setCreate = <K extends keyof SenderAccountCreate>(
    key: K,
    value: SenderAccountCreate[K]
  ) => setCreateForm((current) => ({ ...current, [key]: value }));

  const setEdit = <K extends keyof SenderAccountCreate>(
    key: K,
    value: SenderAccountCreate[K]
  ) => setEditForm((current) => ({ ...current, [key]: value }));

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || creating) return;
    setCreating(true);
    setError(null);
    try {
      await api.post<SenderAccount>(
        `/workspaces/${workspace.id}/sender-accounts`,
        {
          ...createForm,
          username: createForm.username?.trim() || null,
          password: createForm.password?.trim() || null,
          from_name: createForm.from_name?.trim() || null,
          reply_to_email: createForm.reply_to_email?.trim() || null,
        }
      );
      setCreateForm({ ...EMPTY_CREATE });
      await load();
      setNotice(
        "Sender account created. Run a connection test before considering it usable."
      );
    } catch (createError) {
      setError(
        formatApiError(createError, "Unable to create the sender account.")
      );
    } finally {
      setCreating(false);
    }
  };

  const beginEdit = (account: SenderAccount) => {
    setEditId(account.id);
    setCredentialsId(null);
    setEditForm({
      name: account.name,
      smtp_host: account.smtp_host,
      smtp_port: account.smtp_port,
      security_mode: account.security_mode,
      auth_mode: account.auth_mode,
      username: account.username ?? "",
      password: "",
      from_email: account.from_email,
      from_name: account.from_name ?? "",
      reply_to_email: account.reply_to_email ?? "",
    });
  };

  const handleUpdate = async (event: React.FormEvent, accountId: string) => {
    event.preventDefault();
    if (!workspace || actionBusy) return;
    setActionBusy(accountId);
    setError(null);
    try {
      await api.patch<SenderAccount>(
        `/workspaces/${workspace.id}/sender-accounts/${accountId}`,
        {
          name: editForm.name,
          smtp_host: editForm.smtp_host,
          smtp_port: editForm.smtp_port,
          security_mode: editForm.security_mode,
          auth_mode: editForm.auth_mode,
          username: editForm.username?.trim() || null,
          from_email: editForm.from_email,
          from_name: editForm.from_name?.trim() || null,
          reply_to_email: editForm.reply_to_email?.trim() || null,
        }
      );
      setEditId(null);
      await load();
      setNotice(
        "Sender configuration updated. The previous connection-test status was invalidated."
      );
    } catch (updateError) {
      setError(
        formatApiError(updateError, "Unable to update the sender account.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleCredentials = async (
    event: React.FormEvent,
    accountId: string
  ) => {
    event.preventDefault();
    if (!workspace || actionBusy || !credentialPassword) return;
    setActionBusy(accountId);
    setError(null);
    try {
      await api.put<SenderAccount>(
        `/workspaces/${workspace.id}/sender-accounts/${accountId}/credentials`,
        { password: credentialPassword }
      );
      setCredentialPassword("");
      setCredentialsId(null);
      await load();
      setNotice(
        "Credentials replaced. The previous connection-test status was invalidated."
      );
    } catch (credentialError) {
      setError(
        formatApiError(credentialError, "Unable to replace the credentials.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleTest = async (accountId: string) => {
    if (!workspace || actionBusy) return;
    setActionBusy(accountId);
    setError(null);
    try {
      const result = await api.post<SenderAccountTestResult>(
        `/workspaces/${workspace.id}/sender-accounts/${accountId}/test`
      );
      setTestResults((current) => ({ ...current, [accountId]: result }));
      setAccounts((current) =>
        current.map((account) =>
          account.id === accountId ? result.account : account
        )
      );
    } catch (testError) {
      setError(
        formatApiError(testError, "Unable to test the SMTP connection.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  const changeStatus = async (accountId: string, suspend: boolean) => {
    if (!workspace || actionBusy) return;
    setActionBusy(accountId);
    setError(null);
    try {
      await api.post<SenderAccount>(
        `/workspaces/${workspace.id}/sender-accounts/${accountId}/${
          suspend ? "suspend" : "reactivate"
        }`
      );
      await load();
      setNotice(suspend ? "Sender account suspended." : "Sender account reactivated.");
    } catch (statusError) {
      setError(
        formatApiError(statusError, "Unable to change the sender-account status.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-sm text-on-surface-variant">
        Your role does not include sender-account access.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl border border-secondary/30 bg-secondary-container/30 px-4 py-2.5 text-xs font-semibold text-on-secondary-container">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
          <p className="text-xs font-semibold text-error">
            Sender-account action failed
          </p>
          <p className="mt-1 text-[11px] text-on-surface-variant">{error}</p>
        </div>
      )}

      <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-4 py-3 text-[11px] text-on-surface-variant">
        SMTP connectivity is separate from sender identity verification. A
        successful test does not prove ownership of the From address or domain,
        and no email is sent by the connection test.
      </div>

      {canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-on-surface">
              Add sender account
            </h3>
            <span className="text-[10px] text-on-surface-variant">
              Credentials are encrypted and never returned
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="sender-name">
                Account name
              </label>
              <input
                id="sender-name"
                value={createForm.name}
                onChange={(event) => setCreate("name", event.target.value)}
                className={inputClass}
                placeholder="Primary outbound"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-host">
                SMTP host
              </label>
              <input
                id="sender-host"
                value={createForm.smtp_host}
                onChange={(event) => setCreate("smtp_host", event.target.value)}
                className={inputClass}
                placeholder="smtp.example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-port">
                SMTP port
              </label>
              <input
                id="sender-port"
                type="number"
                min={1}
                max={65535}
                value={createForm.smtp_port}
                onChange={(event) =>
                  setCreate("smtp_port", Number(event.target.value))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-security">
                Security
              </label>
              <select
                id="sender-security"
                value={createForm.security_mode}
                onChange={(event) =>
                  setCreate(
                    "security_mode",
                    event.target.value as SmtpSecurityMode
                  )
                }
                className={inputClass}
              >
                {SECURITY_MODE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-auth">
                Authentication
              </label>
              <select
                id="sender-auth"
                value={createForm.auth_mode}
                onChange={(event) =>
                  setCreate("auth_mode", event.target.value as SmtpAuthMode)
                }
                className={inputClass}
              >
                {AUTH_MODE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-username">
                Username
              </label>
              <input
                id="sender-username"
                value={createForm.username ?? ""}
                onChange={(event) => setCreate("username", event.target.value)}
                className={inputClass}
                disabled={createForm.auth_mode === "none"}
                autoComplete="off"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-password">
                Password
              </label>
              <input
                id="sender-password"
                type="password"
                value={createForm.password ?? ""}
                onChange={(event) => setCreate("password", event.target.value)}
                className={inputClass}
                disabled={createForm.auth_mode === "none"}
                autoComplete="new-password"
                placeholder="Leave blank to add later"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-from">
                From email
              </label>
              <input
                id="sender-from"
                type="email"
                value={createForm.from_email}
                onChange={(event) => setCreate("from_email", event.target.value)}
                className={inputClass}
                placeholder="sales@example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-from-name">
                From display name
              </label>
              <input
                id="sender-from-name"
                value={createForm.from_name ?? ""}
                onChange={(event) => setCreate("from_name", event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="sender-reply-to">
                Reply-to
              </label>
              <input
                id="sender-reply-to"
                type="email"
                value={createForm.reply_to_email ?? ""}
                onChange={(event) =>
                  setCreate("reply_to_email", event.target.value)
                }
                className={inputClass}
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create sender account"}
            </button>
          </div>
        </form>
      )}

      {loading && (
        <div className="space-y-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-24 animate-pulse rounded-xl border border-outline-variant/20 bg-surface-container-low"
            />
          ))}
        </div>
      )}

      {!loading && accounts.length === 0 && (
        <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
          <span className="material-symbols-outlined text-2xl text-outline">
            mark_email_unread
          </span>
          <p className="mt-2 text-sm font-semibold text-on-surface">
            No sender accounts configured
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            Add an SMTP account and run a connection test. No campaign can send
            email in this phase.
          </p>
        </div>
      )}

      {!loading &&
        accounts.map((account) => {
          const testResult = testResults[account.id];
          const isBusy = actionBusy === account.id;
          return (
            <div
              key={account.id}
              className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-on-surface">
                      {account.name}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${CONNECTION_STYLES[account.connection_status]}`}
                    >
                      {connectionLabel(account.connection_status)}
                    </span>
                    <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                      {account.account_status}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-on-surface-variant">
                    {account.from_name ? `${account.from_name} · ` : ""}
                    {account.from_email}
                  </p>
                  <p className="text-[10px] text-outline">
                    {account.smtp_host}:{account.smtp_port} ·{" "}
                    {account.security_mode} · auth {account.auth_mode} ·{" "}
                    {account.has_credentials ? "credential stored" : "no credential"}
                  </p>
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Last test: {formatDate(account.last_tested_at)} · Last success:{" "}
                    {formatDate(account.last_success_at)}
                  </p>
                  {account.last_failure_category && (
                    <p className="mt-1 text-[10px] text-error">
                      {account.last_failure_category}:{" "}
                      {account.last_failure_message}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Sender identity: {account.identity_status.replaceAll("_", " ")}.
                    SMTP authentication does not verify the From address.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canTest && (
                    <button
                      type="button"
                      onClick={() => void handleTest(account.id)}
                      disabled={isBusy}
                      className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                    >
                      {isBusy ? "Working…" : "Test connection"}
                    </button>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => beginEdit(account)}
                        className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant"
                      >
                        Edit
                      </button>
                      {account.auth_mode === "password" && (
                        <button
                          type="button"
                          onClick={() => {
                            setCredentialsId(account.id);
                            setCredentialPassword("");
                            setEditId(null);
                          }}
                          className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant"
                        >
                          Replace credential
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void changeStatus(
                            account.id,
                            account.account_status !== "suspended"
                          )
                        }
                        disabled={isBusy}
                        className="h-8 rounded-lg border border-error/25 px-3 text-[10px] font-semibold text-error disabled:opacity-50"
                      >
                        {account.account_status === "suspended"
                          ? "Reactivate"
                          : "Suspend"}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {testResult && (
                <div
                  className={`mt-3 rounded-lg px-3 py-2 text-[10px] ${
                    testResult.success
                      ? "bg-secondary-container/40 text-on-secondary-container"
                      : "bg-error-container/30 text-error"
                  }`}
                >
                  <p className="font-semibold">{testResult.message}</p>
                  <p className="mt-0.5">
                    Tested {formatDate(testResult.tested_at)}
                    {testResult.category
                      ? ` · category: ${testResult.category}`
                      : ""}
                  </p>
                </div>
              )}

              {editId === account.id && canManage && (
                <form
                  onSubmit={(event) => void handleUpdate(event, account.id)}
                  className="mt-3 rounded-lg border border-outline-variant/30 bg-surface-container-low p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className={labelClass} htmlFor={`edit-name-${account.id}`}>
                        Account name
                      </label>
                      <input
                        id={`edit-name-${account.id}`}
                        value={editForm.name}
                        onChange={(event) => setEdit("name", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-host-${account.id}`}>
                        SMTP host
                      </label>
                      <input
                        id={`edit-host-${account.id}`}
                        value={editForm.smtp_host}
                        onChange={(event) => setEdit("smtp_host", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-port-${account.id}`}>
                        SMTP port
                      </label>
                      <input
                        id={`edit-port-${account.id}`}
                        type="number"
                        value={editForm.smtp_port}
                        onChange={(event) =>
                          setEdit("smtp_port", Number(event.target.value))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-security-${account.id}`}>
                        Security
                      </label>
                      <select
                        id={`edit-security-${account.id}`}
                        value={editForm.security_mode}
                        onChange={(event) =>
                          setEdit(
                            "security_mode",
                            event.target.value as SmtpSecurityMode
                          )
                        }
                        className={inputClass}
                      >
                        {SECURITY_MODE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-auth-${account.id}`}>
                        Authentication
                      </label>
                      <select
                        id={`edit-auth-${account.id}`}
                        value={editForm.auth_mode}
                        onChange={(event) =>
                          setEdit("auth_mode", event.target.value as SmtpAuthMode)
                        }
                        className={inputClass}
                      >
                        {AUTH_MODE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-username-${account.id}`}>
                        Username
                      </label>
                      <input
                        id={`edit-username-${account.id}`}
                        value={editForm.username ?? ""}
                        onChange={(event) => setEdit("username", event.target.value)}
                        className={inputClass}
                        disabled={editForm.auth_mode === "none"}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-from-${account.id}`}>
                        From email
                      </label>
                      <input
                        id={`edit-from-${account.id}`}
                        value={editForm.from_email}
                        onChange={(event) => setEdit("from_email", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-from-name-${account.id}`}>
                        From display name
                      </label>
                      <input
                        id={`edit-from-name-${account.id}`}
                        value={editForm.from_name ?? ""}
                        onChange={(event) => setEdit("from_name", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-reply-${account.id}`}>
                        Reply-to
                      </label>
                      <input
                        id={`edit-reply-${account.id}`}
                        value={editForm.reply_to_email ?? ""}
                        onChange={(event) =>
                          setEdit("reply_to_email", event.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditId(null)}
                      className="h-8 rounded-lg bg-surface-container px-3 text-[10px] font-semibold text-on-surface"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                    >
                      Save configuration
                    </button>
                  </div>
                </form>
              )}

              {credentialsId === account.id && canManage && (
                <form
                  onSubmit={(event) => void handleCredentials(event, account.id)}
                  className="mt-3 rounded-lg border border-outline-variant/30 bg-surface-container-low p-3"
                >
                  <label className={labelClass} htmlFor={`credential-${account.id}`}>
                    New SMTP password
                  </label>
                  <input
                    id={`credential-${account.id}`}
                    type="password"
                    value={credentialPassword}
                    onChange={(event) => setCredentialPassword(event.target.value)}
                    className={`${inputClass} max-w-md`}
                    autoComplete="new-password"
                    placeholder="Enter a new password"
                  />
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    The stored secret is never displayed or returned.
                  </p>
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCredentialsId(null);
                        setCredentialPassword("");
                      }}
                      className="h-8 rounded-lg bg-surface-container px-3 text-[10px] font-semibold text-on-surface"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isBusy || !credentialPassword}
                      className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                    >
                      Replace credential
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
    </div>
  );
}
