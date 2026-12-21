"use client";

import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  IMAP_AUTH_OPTIONS,
  IMAP_SECURITY_OPTIONS,
  type InboundMessage,
  type InboundRetrievalResult,
  type ImapAuthMode,
  type ImapSecurityMode,
  type MailboxAccount,
  type MailboxAccountCreate,
  type MailboxAccountTestResult,
  type MailboxConnectionStatus,
} from "@/lib/mailbox-types";
import type { SenderAccount } from "@/lib/sender-account-types";
import {
  canManageMailboxAccounts,
  canReadMailboxAccounts,
  canReadSenderAccounts,
  canReadInboundMessages,
  canRetrieveInboundMessages,
  canTestMailboxAccounts,
} from "@/lib/permissions";

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

const CONNECTION_STYLES: Record<MailboxConnectionStatus, string> = {
  pending_configuration: "bg-error-container/30 text-error",
  untested: "bg-surface-container-high text-on-surface-variant",
  connected: "bg-secondary-container text-on-secondary-container",
  failed: "bg-error-container/40 text-error",
};

const EMPTY_CREATE: MailboxAccountCreate = {
  name: "",
  sender_account_id: "",
  imap_host: "",
  imap_port: 993,
  security_mode: "implicit_tls",
  auth_mode: "password",
  username: "",
  password: "",
  mailbox: "INBOX",
};

function connectionLabel(status: MailboxConnectionStatus): string {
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

export default function MailboxAccountsManager() {
  const { api, workspace } = useWorkspace();
  const canRead = canReadMailboxAccounts(workspace?.role);
  const canManage = canManageMailboxAccounts(workspace?.role);
  const canTest = canTestMailboxAccounts(workspace?.role);
  const canRetrieve = canRetrieveInboundMessages(workspace?.role);
  const canReadMessages = canReadInboundMessages(workspace?.role);

  const [accounts, setAccounts] = useState<MailboxAccount[]>([]);
  const [senderAccounts, setSenderAccounts] = useState<SenderAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<MailboxAccountCreate>({
    ...EMPTY_CREATE,
  });
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<MailboxAccountCreate>({
    ...EMPTY_CREATE,
  });
  const [credentialsId, setCredentialsId] = useState<string | null>(null);
  const [credentialPassword, setCredentialPassword] = useState("");
  const [testResults, setTestResults] = useState<
    Record<string, MailboxAccountTestResult>
  >({});

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<InboundMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [retrievalResult, setRetrievalResult] =
    useState<InboundRetrievalResult | null>(null);

  const loadMessages = useCallback(
    async (accountId: string | null) => {
      if (!workspace || !accountId || !canReadMessages) {
        setMessages([]);
        return;
      }
      setMessagesLoading(true);
      try {
        const result = await api.get<InboundMessage[]>(
          `/workspaces/${workspace.id}/inbound-messages?mailbox_account_id=${accountId}&limit=100`
        );
        setMessages(result);
      } catch (loadError) {
        setError(
          formatApiError(loadError, "Unable to load retrieved messages.")
        );
        setMessages([]);
      } finally {
        setMessagesLoading(false);
      }
    },
    [api, canReadMessages, workspace]
  );

  const load = useCallback(async () => {
    if (!workspace || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const accountList = await api.get<MailboxAccount[]>(
        `/workspaces/${workspace.id}/mailbox-accounts`
      );
      setAccounts(accountList);
      if (accountList.length > 0) {
        setSelectedId((current) =>
          current && accountList.some((account) => account.id === current)
            ? current
            : accountList[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load inbound mailbox accounts.")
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
    if (!workspace || !canReadSenderAccounts(workspace.role)) return;
    void api
      .get<SenderAccount[]>(`/workspaces/${workspace.id}/sender-accounts`)
      .then(setSenderAccounts)
      .catch(() => setSenderAccounts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessages(selectedId);
  }, [loadMessages, selectedId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setCreate = <K extends keyof MailboxAccountCreate>(
    key: K,
    value: MailboxAccountCreate[K]
  ) => setCreateForm((current) => ({ ...current, [key]: value }));

  const setEdit = <K extends keyof MailboxAccountCreate>(
    key: K,
    value: MailboxAccountCreate[K]
  ) => setEditForm((current) => ({ ...current, [key]: value }));

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || creating) return;
    setCreating(true);
    setError(null);
    try {
      await api.post<MailboxAccount>(
        `/workspaces/${workspace.id}/mailbox-accounts`,
        {
          ...createForm,
          sender_account_id: createForm.sender_account_id || null,
          username: createForm.username?.trim() || null,
          password: createForm.password?.trim() || null,
        }
      );
      setCreateForm({ ...EMPTY_CREATE });
      await load();
      setNotice(
        "Mailbox account created. Run a connection test and then retrieve messages explicitly."
      );
    } catch (createError) {
      setError(
        formatApiError(createError, "Unable to create the mailbox account.")
      );
    } finally {
      setCreating(false);
    }
  };

  const beginEdit = (account: MailboxAccount) => {
    setEditId(account.id);
    setCredentialsId(null);
    setEditForm({
      name: account.name,
      sender_account_id: account.sender_account_id ?? "",
      imap_host: account.imap_host,
      imap_port: account.imap_port,
      security_mode: account.security_mode,
      auth_mode: account.auth_mode,
      username: account.username ?? "",
      password: "",
      mailbox: account.mailbox,
    });
  };

  const handleUpdate = async (event: React.FormEvent, accountId: string) => {
    event.preventDefault();
    if (!workspace || actionBusy) return;
    setActionBusy(accountId);
    setError(null);
    try {
      await api.patch<MailboxAccount>(
        `/workspaces/${workspace.id}/mailbox-accounts/${accountId}`,
        {
          name: editForm.name,
          sender_account_id: editForm.sender_account_id || null,
          imap_host: editForm.imap_host,
          imap_port: editForm.imap_port,
          security_mode: editForm.security_mode,
          auth_mode: editForm.auth_mode,
          username: editForm.username?.trim() || null,
          mailbox: editForm.mailbox,
        }
      );
      setEditId(null);
      await load();
      setNotice(
        "Mailbox configuration updated. Previous connection-test status was invalidated."
      );
    } catch (updateError) {
      setError(
        formatApiError(updateError, "Unable to update the mailbox account.")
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
      await api.put<MailboxAccount>(
        `/workspaces/${workspace.id}/mailbox-accounts/${accountId}/credentials`,
        { password: credentialPassword }
      );
      setCredentialPassword("");
      setCredentialsId(null);
      await load();
      setNotice("Mailbox credentials replaced.");
    } catch (credentialError) {
      setError(
        formatApiError(credentialError, "Unable to replace credentials.")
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
      const result = await api.post<MailboxAccountTestResult>(
        `/workspaces/${workspace.id}/mailbox-accounts/${accountId}/test`
      );
      setTestResults((current) => ({ ...current, [accountId]: result }));
      setAccounts((current) =>
        current.map((account) =>
          account.id === accountId ? result.account : account
        )
      );
    } catch (testError) {
      setError(formatApiError(testError, "Unable to test the mailbox."));
    } finally {
      setActionBusy(null);
    }
  };

  const handleRetrieve = async (accountId: string) => {
    if (!workspace || actionBusy || !canRetrieve) return;
    setActionBusy(accountId);
    setError(null);
    try {
      const result = await api.post<InboundRetrievalResult>(
        `/workspaces/${workspace.id}/mailbox-accounts/${accountId}/retrieve`,
        { limit: 20 }
      );
      setRetrievalResult(result);
      setSelectedId(accountId);
      await load();
      await loadMessages(accountId);
      setNotice(
        `Retrieval completed: ${result.stored_count} stored, ${result.skipped_count} skipped, ${result.failed_count} failed.`
      );
    } catch (retrieveError) {
      setError(formatApiError(retrieveError, "Unable to retrieve messages."));
    } finally {
      setActionBusy(null);
    }
  };

  const changeStatus = async (accountId: string, suspend: boolean) => {
    if (!workspace || actionBusy) return;
    setActionBusy(accountId);
    setError(null);
    try {
      await api.post<MailboxAccount>(
        `/workspaces/${workspace.id}/mailbox-accounts/${accountId}/${
          suspend ? "suspend" : "reactivate"
        }`
      );
      await load();
      setNotice(suspend ? "Mailbox suspended." : "Mailbox reactivated.");
    } catch (statusError) {
      setError(formatApiError(statusError, "Unable to change mailbox status."));
    } finally {
      setActionBusy(null);
    }
  };

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-sm text-on-surface-variant">
        Your role does not include inbound mailbox access.
      </div>
    );
  }

  const selectedAccount = accounts.find((account) => account.id === selectedId);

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
            Mailbox action failed
          </p>
          <p className="mt-1 text-[11px] text-on-surface-variant">{error}</p>
        </div>
      )}

      <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-4 py-3 text-[11px] text-on-surface-variant">
        Mailbox connectivity, retrieval activity and retrieved messages are
        separate states. Tests select the mailbox read-only, never send email,
        never change flags and never download attachments.
      </div>

      {canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-on-surface">
              Add inbound mailbox
            </h3>
            <span className="text-[10px] text-on-surface-variant">
              Credentials are encrypted and never returned
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="mailbox-name">
                Account label
              </label>
              <input
                id="mailbox-name"
                value={createForm.name}
                onChange={(event) => setCreate("name", event.target.value)}
                className={inputClass}
                placeholder="Sales inbox"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-sender">
                Linked SMTP sender
              </label>
              <select
                id="mailbox-sender"
                value={createForm.sender_account_id ?? ""}
                onChange={(event) =>
                  setCreate("sender_account_id", event.target.value)
                }
                className={inputClass}
              >
                <option value="">No linked sender</option>
                {senderAccounts.map((sender) => (
                  <option key={sender.id} value={sender.id}>
                    {sender.name} · {sender.from_email}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-host">
                IMAP host
              </label>
              <input
                id="mailbox-host"
                value={createForm.imap_host}
                onChange={(event) => setCreate("imap_host", event.target.value)}
                className={inputClass}
                placeholder="imap.example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-port">
                IMAP port
              </label>
              <input
                id="mailbox-port"
                type="number"
                min={1}
                max={65535}
                value={createForm.imap_port}
                onChange={(event) =>
                  setCreate("imap_port", Number(event.target.value))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-security">
                Security
              </label>
              <select
                id="mailbox-security"
                value={createForm.security_mode}
                onChange={(event) =>
                  setCreate(
                    "security_mode",
                    event.target.value as ImapSecurityMode
                  )
                }
                className={inputClass}
              >
                {IMAP_SECURITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-folder">
                Mailbox / folder
              </label>
              <input
                id="mailbox-folder"
                value={createForm.mailbox}
                onChange={(event) => setCreate("mailbox", event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-auth">
                Authentication
              </label>
              <select
                id="mailbox-auth"
                value={createForm.auth_mode}
                onChange={(event) =>
                  setCreate("auth_mode", event.target.value as ImapAuthMode)
                }
                className={inputClass}
              >
                {IMAP_AUTH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-username">
                Username
              </label>
              <input
                id="mailbox-username"
                value={createForm.username ?? ""}
                onChange={(event) => setCreate("username", event.target.value)}
                className={inputClass}
                disabled={createForm.auth_mode === "none"}
                autoComplete="off"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="mailbox-password">
                Password
              </label>
              <input
                id="mailbox-password"
                type="password"
                value={createForm.password ?? ""}
                onChange={(event) => setCreate("password", event.target.value)}
                className={inputClass}
                disabled={createForm.auth_mode === "none"}
                autoComplete="new-password"
                placeholder="Leave blank to add later"
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create mailbox account"}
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
            move_to_inbox
          </span>
          <p className="mt-2 text-sm font-semibold text-on-surface">
            No inbound mailboxes configured
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            Add an IMAP account and run a safe connection test. Retrieval is
            explicit and bounded.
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
                    {account.imap_host}:{account.imap_port} ·{" "}
                    {account.mailbox} · {account.security_mode} · auth{" "}
                    {account.auth_mode}
                  </p>
                  <p className="text-[10px] text-outline">
                    {account.has_credentials ? "credential stored" : "no credential"}
                    {account.sender_account_id
                      ? " · linked to an SMTP sender"
                      : ""}
                  </p>
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Last connection test: {formatDate(account.last_tested_at)} ·
                    Last retrieval: {formatDate(account.last_retrieval_at)} ·{" "}
                    {account.last_retrieval_message_count} stored last run
                  </p>
                  {account.last_failure_category && (
                    <p className="mt-1 text-[10px] text-error">
                      {account.last_failure_category}:{" "}
                      {account.last_failure_message}
                    </p>
                  )}
                  {account.last_retrieval_error_category && (
                    <p className="mt-1 text-[10px] text-error">
                      Retrieval error: {account.last_retrieval_error_category} ·{" "}
                      {account.last_retrieval_error_message}
                    </p>
                  )}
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
                  {canRetrieve && (
                    <button
                      type="button"
                      onClick={() => void handleRetrieve(account.id)}
                      disabled={isBusy}
                      className="h-8 rounded-lg bg-secondary px-3 text-[10px] font-semibold text-on-secondary disabled:opacity-50"
                    >
                      Retrieve messages
                    </button>
                  )}
                  {canReadMessages && (
                    <button
                      type="button"
                      onClick={() => setSelectedId(account.id)}
                      className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant"
                    >
                      View messages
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
                      <label className={labelClass} htmlFor={`edit-mailbox-name-${account.id}`}>
                        Account label
                      </label>
                      <input
                        id={`edit-mailbox-name-${account.id}`}
                        value={editForm.name}
                        onChange={(event) => setEdit("name", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-host-${account.id}`}>
                        IMAP host
                      </label>
                      <input
                        id={`edit-mailbox-host-${account.id}`}
                        value={editForm.imap_host}
                        onChange={(event) => setEdit("imap_host", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-port-${account.id}`}>
                        IMAP port
                      </label>
                      <input
                        id={`edit-mailbox-port-${account.id}`}
                        type="number"
                        value={editForm.imap_port}
                        onChange={(event) =>
                          setEdit("imap_port", Number(event.target.value))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-security-${account.id}`}>
                        Security
                      </label>
                      <select
                        id={`edit-mailbox-security-${account.id}`}
                        value={editForm.security_mode}
                        onChange={(event) =>
                          setEdit(
                            "security_mode",
                            event.target.value as ImapSecurityMode
                          )
                        }
                        className={inputClass}
                      >
                        {IMAP_SECURITY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-auth-${account.id}`}>
                        Authentication
                      </label>
                      <select
                        id={`edit-mailbox-auth-${account.id}`}
                        value={editForm.auth_mode}
                        onChange={(event) =>
                          setEdit("auth_mode", event.target.value as ImapAuthMode)
                        }
                        className={inputClass}
                      >
                        {IMAP_AUTH_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-folder-${account.id}`}>
                        Mailbox / folder
                      </label>
                      <input
                        id={`edit-mailbox-folder-${account.id}`}
                        value={editForm.mailbox}
                        onChange={(event) => setEdit("mailbox", event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-username-${account.id}`}>
                        Username
                      </label>
                      <input
                        id={`edit-mailbox-username-${account.id}`}
                        value={editForm.username ?? ""}
                        onChange={(event) => setEdit("username", event.target.value)}
                        className={inputClass}
                        disabled={editForm.auth_mode === "none"}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`edit-mailbox-sender-${account.id}`}>
                        Linked SMTP sender
                      </label>
                      <select
                        id={`edit-mailbox-sender-${account.id}`}
                        value={editForm.sender_account_id ?? ""}
                        onChange={(event) =>
                          setEdit("sender_account_id", event.target.value)
                        }
                        className={inputClass}
                      >
                        <option value="">No linked sender</option>
                        {senderAccounts.map((sender) => (
                          <option key={sender.id} value={sender.id}>
                            {sender.name} · {sender.from_email}
                          </option>
                        ))}
                      </select>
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
                  <label className={labelClass} htmlFor={`mailbox-credential-${account.id}`}>
                    New IMAP password
                  </label>
                  <input
                    id={`mailbox-credential-${account.id}`}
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

      {canReadMessages && selectedAccount && (
        <section className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-on-surface">
                Retrieved messages · {selectedAccount.name}
              </h3>
              <p className="mt-0.5 text-[10px] text-on-surface-variant">
                Read-only snapshots. Bodies are plain text; attachments and raw
                protocol transcripts are not stored.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadMessages(selectedAccount.id)}
              className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant"
            >
              Refresh messages
            </button>
          </div>

          {retrievalResult && (
            <p className="mt-2 rounded-lg bg-surface-container-low px-3 py-2 text-[10px] text-on-surface-variant">
              Last retrieval: {retrievalResult.stored_count} stored ·{" "}
              {retrievalResult.skipped_count} skipped ·{" "}
              {retrievalResult.failed_count} failed · UIDVALIDITY{" "}
              {retrievalResult.uidvalidity}
              {retrievalResult.last_uid
                ? ` · last UID ${retrievalResult.last_uid}`
                : ""}
            </p>
          )}

          {messagesLoading && (
            <p className="mt-3 text-[11px] text-on-surface-variant">
              Loading messages…
            </p>
          )}
          {!messagesLoading && messages.length === 0 && (
            <p className="mt-3 rounded-lg border border-dashed border-outline-variant/40 px-3 py-5 text-center text-[11px] text-on-surface-variant">
              No messages have been retrieved for this mailbox. Connectivity
              alone does not retrieve messages.
            </p>
          )}
          {!messagesLoading && messages.length > 0 && (
            <ul className="mt-3 divide-y divide-outline-variant/20 overflow-hidden rounded-lg border border-outline-variant/25">
              {messages.map((message) => (
                <li key={message.id} className="bg-surface-container-lowest px-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[11px] font-bold text-on-surface">
                      {message.subject || "(no subject)"}
                    </p>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        message.processing_status === "failed"
                          ? "bg-error-container/40 text-error"
                          : "bg-secondary-container text-on-secondary-container"
                      }`}
                    >
                      {message.processing_status}
                    </span>
                  </div>
                  <p className="truncate text-[10px] text-on-surface-variant">
                    {message.from_name
                      ? `${message.from_name} · ${message.from_email}`
                      : message.from_email ?? "Unknown sender"}
                    {" · "}
                    {formatDate(message.message_date)}
                    {" · UID "}
                    {message.uid}
                  </p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[11px] text-on-surface-variant">
                    {message.body_text || "No plain-text body extracted."}
                  </p>
                  {message.contact_id && (
                    <p className="mt-1 text-[9px] font-semibold text-primary">
                      Matched to workspace contact
                    </p>
                  )}
                  {message.parse_error_message && (
                    <p className="mt-1 text-[9px] text-error">
                      {message.parse_error_message}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
