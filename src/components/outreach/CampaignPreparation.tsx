"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import FollowUpSequenceEditor from "@/components/outreach/FollowUpSequenceEditor";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatFollowUpDelay } from "@/lib/follow-up-defaults";
import { formatApiError } from "@/lib/display";
import type { CampaignExecution } from "@/lib/delivery-types";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import { leadStageLabel, qualificationLabel } from "@/lib/lead-display";
import {
  formatSenderIdentity,
  getManagedSenderReadiness,
  managedStatusClasses,
} from "@/lib/managed-email";
import {
  CAMPAIGN_STATUS_STYLES,
  RECIPIENT_STATUS_STYLES,
  campaignStatusLabel,
  countCampaignRecipients,
  formatOutreachDateTime,
  isCampaignEditableStatus,
  recipientStatusLabel,
} from "@/lib/outreach-display";
import type {
  CampaignApproval,
  CampaignDetail,
  CampaignMessageFormat,
  CampaignRecipient,
  FollowUpProgress,
  FollowUpSequence,
  MessageDraft,
  RecipientEligibility,
} from "@/lib/outreach-types";
import type { SenderAccount } from "@/lib/sender-account-types";

export type PrepStep = "basics" | "audience" | "message" | "review";

interface CampaignPreparationProps {
  campaign: CampaignDetail;
  recipients: CampaignRecipient[];
  approvals: CampaignApproval[];
  drafts: Record<string, MessageDraft | null>;
  followUpSequence: FollowUpSequence | null;
  followUpProgress: FollowUpProgress[];
  contacts: Contact[];
  leads: Lead[];
  organisations: Organisation[];
  senderAccounts: SenderAccount[];
  execution: CampaignExecution | null;
  activeStep: PrepStep;
  onStepChange: (step: PrepStep | "activity") => void;
  canManage: boolean;
  canApprove: boolean;
  canActivate: boolean;
  canCancel: boolean;
  isDemoMode: boolean;
  creditBalance: number | null;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

const STEPS: Array<{ id: PrepStep; label: string; icon: string }> = [
  { id: "basics", label: "Basics", icon: "edit_note" },
  { id: "audience", label: "Audience", icon: "group" },
  { id: "message", label: "Message", icon: "mail" },
  { id: "review", label: "Review", icon: "task_alt" },
];

function buttonBase(primary = false, danger = false): string {
  if (danger) {
    return "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-error/30 px-3.5 text-[11px] font-bold text-error disabled:cursor-default disabled:opacity-50";
  }
  if (primary) {
    return "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:cursor-default disabled:opacity-50";
  }
  return "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface disabled:cursor-default disabled:opacity-50";
}

function readinessSummaryForIssues(issues: string[]): string {
  return issues[0] ?? "Sending is unavailable until email setup is complete.";
}

export default function CampaignPreparation({
  campaign,
  recipients,
  approvals,
  drafts,
  followUpSequence,
  followUpProgress,
  contacts,
  leads,
  organisations,
  senderAccounts,
  execution,
  activeStep,
  onStepChange,
  canManage,
  canApprove,
  canActivate,
  canCancel,
  isDemoMode,
  creditBalance,
  onRefresh,
  onSuccess,
}: CampaignPreparationProps) {
  const counts = useMemo(
    () => countCampaignRecipients(recipients),
    [recipients]
  );
  const approvedRecipients = recipients.filter(
    (recipient) => recipient.status === "approved"
  );
  const readyMessages = approvedRecipients.filter((recipient) => {
    const draft = drafts[recipient.id];
    return Boolean(draft?.subject.trim() && draft?.body.trim());
  }).length;
  const latestApproval = campaign.latest_approval ?? approvals[0] ?? null;

  const stepComplete: Record<PrepStep, boolean> = {
    basics: Boolean(campaign.name.trim()),
    audience:
      counts.pendingReview === 0 && approvedRecipients.length > 0,
    message:
      approvedRecipients.length > 0 &&
      readyMessages === approvedRecipients.length,
    review: false,
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words text-base font-extrabold text-on-surface sm:text-lg">
                {campaign.name}
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CAMPAIGN_STATUS_STYLES[campaign.status]}`}
              >
                {campaignStatusLabel(campaign.status)}
              </span>
              <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                Revision {campaign.revision}
              </span>
              {latestApproval ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    latestApproval.status === "approved"
                      ? "bg-secondary-container text-on-secondary-container"
                      : latestApproval.status === "rejected"
                        ? "bg-error-container/40 text-error"
                        : "bg-surface-container-high text-on-surface-variant"
                  }`}
                >
                  Approval {latestApproval.status}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">
              Review the campaign and approve it before Clientol sends anything.
              Saving a draft never sends email.
            </p>
          </div>
        </div>

        {campaign.status !== "draft" ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
            This campaign is {campaignStatusLabel(campaign.status)}. Changes
            create a new revision and need approval again.
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((step, index) => {
            const active = activeStep === step.id;
            const complete =
              step.id === "review" ? campaign.status === "approved" : stepComplete[step.id];
            return (
              <button
                key={step.id}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => onStepChange(step.id)}
                className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-[11px] font-bold transition-colors ${
                  active
                    ? "border-primary/40 bg-primary-fixed/40 text-on-surface"
                    : "border-outline-variant/25 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                    complete
                      ? "bg-emerald-600 text-white"
                      : active
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container-high text-on-surface-variant"
                  }`}
                >
                  {complete ? "✓" : index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate">{step.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {!canManage ? (
        <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3.5 py-2.5 text-[11px] text-on-surface-variant">
          Your role can review this campaign preparation but cannot change
          prospects, messages or sending settings. You can still approve it if
          approval is allowed for your role.
        </p>
      ) : null}

      {activeStep === "basics" ? (
        <BasicsStep
          campaign={campaign}
          canManage={canManage}
          onStepChange={onStepChange}
          onRefresh={onRefresh}
          onSuccess={onSuccess}
        />
      ) : null}

      {activeStep === "audience" ? (
        <AudienceStep
          campaign={campaign}
          recipients={recipients}
          contacts={contacts}
          leads={leads}
          organisations={organisations}
          canManage={canManage}
          onRefresh={onRefresh}
          onSuccess={onSuccess}
          onStepChange={onStepChange}
        />
      ) : null}

      {activeStep === "message" ? (
        <MessageStep
          campaign={campaign}
          recipients={recipients}
          drafts={drafts}
          senderAccounts={senderAccounts}
          canManage={canManage}
          isDemoMode={isDemoMode}
          onRefresh={onRefresh}
          onSuccess={onSuccess}
          onStepChange={onStepChange}
        />
      ) : null}

      {activeStep === "review" ? (
        <ReviewStep
          campaign={campaign}
          recipients={recipients}
          approvals={approvals}
          drafts={drafts}
          followUpSequence={followUpSequence}
          followUpProgress={followUpProgress}
          senderAccounts={senderAccounts}
          execution={execution}
          canManage={canManage}
          canApprove={canApprove}
          canActivate={canActivate}
          canCancel={canCancel}
          isDemoMode={isDemoMode}
          creditBalance={creditBalance}
          onStepChange={onStepChange}
          onRefresh={onRefresh}
          onSuccess={onSuccess}
        />
      ) : null}
    </div>
  );
}

function BasicsStep({
  campaign,
  canManage,
  onStepChange,
  onRefresh,
  onSuccess,
}: {
  campaign: CampaignDetail;
  canManage: boolean;
  onStepChange: (step: PrepStep | "activity") => void;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const { api, workspace } = useWorkspace();
  const [name, setName] = useState(campaign.name);
  const [description, setDescription] = useState(campaign.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    name.trim() !== campaign.name ||
    (description.trim() || "") !== (campaign.description ?? "");

  const continueNext = async () => {
    if (!canManage || !dirty) {
      onStepChange("audience");
      return;
    }
    if (!name.trim()) {
      setError("Campaign name is required.");
      return;
    }
    if (!workspace || saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.patch<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}`,
        {
          name: name.trim(),
          description: description.trim() || null,
        }
      );
      await onRefresh();
      onSuccess(
        campaign.status === "draft"
          ? "Campaign basics saved."
          : "Campaign basics saved. A new revision was created and prior approval was invalidated if applicable."
      );
      onStepChange("audience");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save campaign basics."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
      <h3 className="text-sm font-bold text-on-surface">Campaign basics</h3>
      <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
        Give this campaign a clear internal name and optional description.
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
        >
          {error}
        </p>
      ) : null}
      <div className="mt-3 space-y-3">
        <div>
          <label className={labelClass} htmlFor="campaign-basics-name">
            Campaign name *
          </label>
          <input
            id="campaign-basics-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={!canManage || saving}
            className={inputClass}
            placeholder="e.g. UK Brand Design Outreach"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="campaign-basics-description">
            Description or objective (optional)
          </label>
          <textarea
            id="campaign-basics-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            disabled={!canManage || saving}
            rows={3}
            className={inputClass}
            placeholder="What is this campaign for?"
          />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onStepChange("audience")}
          disabled={saving}
          className={buttonBase()}
        >
          Skip to audience
        </button>
        <button
          type="button"
          onClick={() => void continueNext()}
          disabled={saving || (canManage && !name.trim())}
          className={buttonBase(true)}
        >
          {saving
            ? "Saving…"
            : canManage && dirty
              ? "Save & continue"
              : "Continue to audience"}
          <span className="material-symbols-outlined text-[16px]">
            arrow_forward
          </span>
        </button>
      </div>
    </section>
  );
}

interface AudienceOption {
  key: string;
  leadId: string | null;
  contactId: string;
  label: string;
  role: string;
  email: string;
  organisationName: string;
  location: string;
  context: string;
  selectable: boolean;
  reason: string | null;
  alreadyRecipient: boolean;
}

function audienceReason(
  contact: Contact,
  email: string,
  recipientContactIds: Set<string>,
  recipientEmails: Set<string>
): { selectable: boolean; reason: string | null; alreadyRecipient: boolean } {
  if (recipientContactIds.has(contact.id)) {
    return {
      selectable: false,
      reason: "Already added to this campaign.",
      alreadyRecipient: true,
    };
  }
  if (contact.archived_at) {
    return {
      selectable: false,
      reason: "This contact is archived.",
      alreadyRecipient: false,
    };
  }
  if (!email) {
    return {
      selectable: false,
      reason: "This contact has no email address and cannot be added.",
      alreadyRecipient: false,
    };
  }
  if (
    contact.email_verification_status === "risky" ||
    contact.email_verification_status === "invalid"
  ) {
    return {
      selectable: false,
      reason: `Email verification is ${contact.email_verification_status}; the recipient would be excluded.`,
      alreadyRecipient: false,
    };
  }
  if (recipientEmails.has(email.toLowerCase())) {
    return {
      selectable: false,
      reason: "A recipient with this email address is already in the campaign.",
      alreadyRecipient: true,
    };
  }
  return { selectable: true, reason: null, alreadyRecipient: false };
}

function AudienceStep({
  campaign,
  recipients,
  contacts,
  leads,
  organisations,
  canManage,
  onRefresh,
  onSuccess,
  onStepChange,
}: {
  campaign: CampaignDetail;
  recipients: CampaignRecipient[];
  contacts: Contact[];
  leads: Lead[];
  organisations: Organisation[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onStepChange: (step: PrepStep | "activity") => void;
}) {
  const { api, workspace } = useWorkspace();
  const editable = canManage && isCampaignEditableStatus(campaign.status);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [busyRecipient, setBusyRecipient] = useState<string | null>(null);
  const [excludeId, setExcludeId] = useState<string | null>(null);
  const [excludeReason, setExcludeReason] = useState("");
  const [liveEligibility, setLiveEligibility] = useState<
    Record<string, RecipientEligibility>
  >({});
  const [reviewError, setReviewError] = useState<string | null>(null);

  const counts = useMemo(
    () => countCampaignRecipients(recipients),
    [recipients]
  );
  const organisationById = useMemo(
    () => new Map(organisations.map((item) => [item.id, item])),
    [organisations]
  );
  const recipientContactIds = useMemo(
    () => new Set(recipients.map((item) => item.contact_id)),
    [recipients]
  );
  const recipientEmails = useMemo(
    () => new Set(recipients.map((item) => item.email.trim().toLowerCase())),
    [recipients]
  );

  const { leadOptions, otherOptions } = useMemo(() => {
    const activeLeads = leads.filter((lead) => !lead.archived_at);
    const leadContactIds = new Set(
      activeLeads
        .map((lead) => lead.contact_id)
        .filter((value): value is string => Boolean(value))
    );
    const activeContacts = contacts.filter((contact) => !contact.archived_at);

    const makeOption = (
      contact: Contact,
      lead: Lead | null
    ): AudienceOption => {
      const email = (contact.email ?? "").trim();
      const orgId =
        contact.current_employment?.organisation_id ??
        lead?.organisation_id ??
        null;
      const organisation = orgId ? organisationById.get(orgId) : undefined;
      const organisationName =
        organisation?.name ??
        contact.current_employment?.organisation_name ??
        lead?.display_name ??
        "No organisation";
      const location =
        [contact.city ?? organisation?.city, contact.country ?? organisation?.country]
          .filter(Boolean)
          .join(", ") || "Location not supplied";
      const eligibility = audienceReason(
        contact,
        email,
        recipientContactIds,
        recipientEmails
      );
      return {
        key: lead ? `lead:${lead.id}` : `contact:${contact.id}`,
        leadId: lead?.id ?? null,
        contactId: contact.id,
        label: contact.full_name,
        role: [contact.job_title ?? contact.title, organisationName]
          .filter(Boolean)
          .join(" · "),
        email: email || "No email address",
        organisationName,
        location,
        context: lead
          ? `Lead: ${leadStageLabel(lead.status)} · Qualification: ${qualificationLabel(
              lead.qualification_status
            )} · ${location}`
          : location,
        selectable: eligibility.selectable,
        reason: eligibility.reason,
        alreadyRecipient: eligibility.alreadyRecipient,
      };
    };

    const leadList: AudienceOption[] = activeLeads.map((lead) => {
      const contact = lead.contact_id
        ? contacts.find((item) => item.id === lead.contact_id)
        : undefined;
      if (!contact) {
        const organisation = lead.organisation_id
          ? organisationById.get(lead.organisation_id)
          : undefined;
        return {
          key: `lead:${lead.id}`,
          leadId: lead.id,
          contactId: "",
          label: organisation?.name ?? lead.display_name,
          role: lead.display_name,
          email: "No linked contact",
          organisationName: organisation?.name ?? lead.display_name,
          location: "Location not supplied",
          context: "No contact is linked to this saved lead.",
          selectable: false,
          reason:
            "No contact is linked to this saved lead. Add a contact in Leads before selecting it for outreach.",
          alreadyRecipient: false,
        };
      }
      return makeOption(contact, lead);
    });

    const otherList = activeContacts
      .filter((contact) => !leadContactIds.has(contact.id))
      .map((contact) => makeOption(contact, null));

    return { leadOptions: leadList, otherOptions: otherList };
  }, [
    contacts,
    leads,
    organisationById,
    recipientContactIds,
    recipientEmails,
  ]);

  const allOptions = useMemo(
    () => [...leadOptions, ...otherOptions],
    [leadOptions, otherOptions]
  );

  const toggleOption = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const addSelected = async () => {
    if (!workspace || !editable || adding || selected.size === 0) return;
    setAdding(true);
    setAddError(null);
    const chosen = allOptions.filter((option) => selected.has(option.key));
    let addedCount = 0;
    const errors: string[] = [];
    const succeededKeys = new Set<string>();
    for (const option of chosen) {
      if (!option.selectable || !option.contactId) continue;
      try {
        await api.post<CampaignRecipient>(
          `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients`,
          {
            contact_id: option.contactId,
            workspace_lead_id: option.leadId,
          }
        );
        addedCount += 1;
        succeededKeys.add(option.key);
      } catch (addError) {
        errors.push(
          `${option.label}: ${formatApiError(addError, "Unable to add recipient.")}`
        );
      }
    }
    setSelected((current) => {
      const next = new Set(current);
      succeededKeys.forEach((key) => next.delete(key));
      return next;
    });
    if (addedCount > 0) {
      await onRefresh();
      onSuccess(
        `${addedCount} recipient${addedCount === 1 ? "" : "s"} added. Review eligibility before submitting.`
      );
    }
    if (errors.length > 0) {
      setAddError(errors.join(" "));
    }
    setAdding(false);
  };

  const reviewRecipient = async (
    recipient: CampaignRecipient,
    status: "approved" | "excluded",
    reason?: string
  ) => {
    if (!workspace || !editable || busyRecipient) return;
    setBusyRecipient(recipient.id);
    setReviewError(null);
    try {
      await api.post<CampaignRecipient>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients/${recipient.id}/review`,
        {
          status,
          reason: status === "excluded" ? reason?.trim() || "Excluded during manual review" : null,
        }
      );
      setExcludeId(null);
      setExcludeReason("");
      await onRefresh();
      onSuccess(
        status === "approved"
          ? `${recipient.recipient_name} approved for campaign preparation.`
          : `${recipient.recipient_name} excluded.`
      );
    } catch (error) {
      setReviewError(
        formatApiError(error, "Unable to review the recipient.")
      );
    } finally {
      setBusyRecipient(null);
    }
  };

  const removeRecipient = async (recipient: CampaignRecipient) => {
    if (!workspace || !editable || busyRecipient) return;
    setBusyRecipient(recipient.id);
    setReviewError(null);
    try {
      await api.delete(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients/${recipient.id}`
      );
      await onRefresh();
      onSuccess(`${recipient.recipient_name} removed from the campaign.`);
    } catch (error) {
      setReviewError(
        formatApiError(error, "Unable to remove the recipient.")
      );
    } finally {
      setBusyRecipient(null);
    }
  };

  const recheckEligibility = async (recipient: CampaignRecipient) => {
    if (!workspace || busyRecipient) return;
    setBusyRecipient(recipient.id);
    setReviewError(null);
    try {
      const result = await api.get<RecipientEligibility>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients/${recipient.id}/eligibility`
      );
      setLiveEligibility((current) => ({
        ...current,
        [recipient.id]: result,
      }));
    } catch (error) {
      setReviewError(
        formatApiError(error, "Unable to recheck recipient eligibility.")
      );
    } finally {
      setBusyRecipient(null);
    }
  };

  const renderOption = (option: AudienceOption) => (
    <label
      key={option.key}
      className={`flex items-start gap-3 rounded-xl border p-3 ${
        option.selectable
          ? "cursor-pointer border-outline-variant/25 bg-surface-container-low hover:bg-surface-container"
          : "border-outline-variant/20 bg-surface-container-low/60"
      }`}
    >
      <input
        type="checkbox"
        checked={selected.has(option.key)}
        disabled={!option.selectable || adding}
        onChange={() => toggleOption(option.key)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="break-words text-xs font-bold text-on-surface">
            {option.label}
          </span>
          {option.alreadyRecipient ? (
            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[9px] font-bold text-on-surface-variant">
              Already added
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block break-words text-[11px] text-on-surface-variant">
          {option.role}
        </span>
        <span className="block break-all text-[11px] text-primary">
          {option.email}
        </span>
        <span className="mt-0.5 block text-[10px] text-on-surface-variant">
          {option.context}
        </span>
        {option.reason ? (
          <span
            className={`mt-1 block text-[10px] ${
              option.alreadyRecipient ? "text-outline" : "text-amber-800"
            }`}
          >
            {option.reason}
          </span>
        ) : null}
      </span>
    </label>
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              Selected recipients
            </h3>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Review eligibility before messages and launch. Records without a
              usable email are excluded.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
            <span className="rounded-full bg-secondary-container px-2 py-1 text-on-secondary-container">
              {counts.approved} approved
            </span>
            {counts.pendingReview > 0 ? (
              <span className="rounded-full bg-amber-50 px-2 py-1 text-amber-800">
                {counts.pendingReview} needs review
              </span>
            ) : null}
            {counts.excluded > 0 ? (
              <span className="rounded-full bg-error-container/40 px-2 py-1 text-error">
                {counts.excluded} excluded
              </span>
            ) : null}
          </div>
        </div>

        {reviewError ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
          >
            {reviewError}
          </p>
        ) : null}

        {recipients.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-5 text-center">
            <span className="material-symbols-outlined text-2xl text-outline">
              group_add
            </span>
            <p className="mt-1.5 text-xs font-semibold text-on-surface">
              No recipients selected yet
            </p>
            <p className="mt-1 text-[11px] text-on-surface-variant">
              Choose saved leads or workspace contacts below to add recipients.
            </p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {recipients.map((recipient) => {
              const eligibility = liveEligibility[recipient.id];
              const busy = busyRecipient === recipient.id;
              return (
                <li
                  key={recipient.id}
                  className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="break-words text-xs font-bold text-on-surface">
                          {recipient.recipient_name}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${RECIPIENT_STATUS_STYLES[recipient.status]}`}
                        >
                          {recipientStatusLabel(recipient.status)}
                        </span>
                      </div>
                      <p className="break-all text-[11px] text-on-surface-variant">
                        {recipient.email}
                        {recipient.organisation_name
                          ? ` · ${recipient.organisation_name}`
                          : ""}
                      </p>
                      <p className="mt-0.5 text-[10px] text-outline">
                        Email verification: {recipient.email_verification_status}{" "}
                        · Consent: {recipient.consent_status.replaceAll("_", " ")}
                      </p>
                      {recipient.exclusion_reason ? (
                        <p className="mt-1 text-[11px] text-error">
                          {recipient.exclusion_reason}
                        </p>
                      ) : null}
                      {recipient.eligibility_notes.map((note) => (
                        <p
                          key={note}
                          className="mt-0.5 text-[10px] text-on-surface-variant"
                        >
                          {note}
                        </p>
                      ))}
                      {eligibility ? (
                        <div className="mt-1.5 rounded-lg bg-surface-container-lowest px-2.5 py-2 text-[10px]">
                          <p
                            className={`font-bold ${
                              eligibility.eligible
                                ? "text-emerald-800"
                                : "text-error"
                            }`}
                          >
                            Live eligibility: {eligibility.status}
                            {eligibility.suppressed ? " · suppressed" : ""}
                          </p>
                          {eligibility.reasons.length > 0 ? (
                            <p className="mt-0.5 text-error">
                              {eligibility.reasons.join(", ")}
                            </p>
                          ) : null}
                          {eligibility.warnings.length > 0 ? (
                            <p className="mt-0.5 text-on-surface-variant">
                              {eligibility.warnings.join(" ")}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void recheckEligibility(recipient)}
                        disabled={busy}
                        className="min-h-9 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:opacity-50"
                      >
                        Recheck
                      </button>
                      {canManage && recipient.status === "pending_review" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void reviewRecipient(recipient, "approved")
                            }
                            disabled={busy || !editable}
                            className="min-h-9 rounded-lg bg-secondary-container px-2.5 text-[10px] font-bold text-on-secondary-container disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExcludeId(recipient.id);
                              setExcludeReason("");
                            }}
                            disabled={busy || !editable}
                            className="min-h-9 rounded-lg bg-error-container/40 px-2.5 text-[10px] font-bold text-error disabled:opacity-50"
                          >
                            Exclude
                          </button>
                        </>
                      ) : null}
                      {editable && recipient.status !== "excluded" ? (
                        <button
                          type="button"
                          onClick={() => void removeRecipient(recipient)}
                          disabled={busy}
                          className="min-h-9 rounded-lg border border-error/25 px-2.5 text-[10px] font-semibold text-error disabled:opacity-50"
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {excludeId === recipient.id ? (
                    <div className="mt-2 rounded-lg border border-error/20 bg-error-container/10 p-2.5">
                      <label
                        className={labelClass}
                        htmlFor={`exclude-reason-${recipient.id}`}
                      >
                        Reason for excluding this recipient *
                      </label>
                      <input
                        id={`exclude-reason-${recipient.id}`}
                        value={excludeReason}
                        onChange={(event) =>
                          setExcludeReason(event.target.value)
                        }
                        className={inputClass}
                        placeholder="Explain why this recipient is excluded"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void reviewRecipient(
                              recipient,
                              "excluded",
                              excludeReason
                            )
                          }
                          disabled={busy || !excludeReason.trim()}
                          className={buttonBase(false, true)}
                        >
                          Confirm exclude
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExcludeId(null);
                            setExcludeReason("");
                          }}
                          disabled={busy}
                          className={buttonBase()}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editable ? (
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Add recipients from saved leads
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                Recipients must be workspace contacts with a usable email.
                Missing email, archived contacts and risky or invalid email
                statuses cannot be selected.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void addSelected()}
              disabled={selected.size === 0 || adding}
              className={buttonBase(true)}
            >
              <span className="material-symbols-outlined text-[16px]">
                person_add
              </span>
              {adding
                ? "Adding…"
                : `Add selected${selected.size > 0 ? ` (${selected.size})` : ""}`}
            </button>
          </div>

          {addError ? (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
            >
              {addError}
            </p>
          ) : null}

          {leadOptions.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-xs text-on-surface-variant">
              No saved leads are available yet.{" "}
              <Link
                href="/leads"
                className="font-bold text-primary hover:underline"
              >
                Open Leads
              </Link>{" "}
              to add or qualify a lead first.
            </p>
          ) : (
            <div className="mt-3 space-y-2">{leadOptions.map(renderOption)}</div>
          )}

          {otherOptions.length > 0 ? (
            <details className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <summary className="cursor-pointer text-xs font-bold text-on-surface">
                Other workspace contacts ({otherOptions.length})
              </summary>
              <p className="mt-1 text-[10px] text-on-surface-variant">
                Contacts not linked to an active saved lead.
              </p>
              <div className="mt-2 space-y-2">
                {otherOptions.map(renderOption)}
              </div>
            </details>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onStepChange("basics")}
              className={buttonBase()}
            >
              <span className="material-symbols-outlined text-[16px]">
                arrow_back
              </span>
              Back to basics
            </button>
            <button
              type="button"
              onClick={() => onStepChange("message")}
              className={buttonBase(true)}
            >
              Continue to message
              <span className="material-symbols-outlined text-[16px]">
                arrow_forward
              </span>
            </button>
          </div>
          {counts.pendingReview > 0 ? (
            <p className="mt-2 text-right text-[10px] text-amber-800">
              Review pending recipients before submitting for launch approval.
            </p>
          ) : null}
        </section>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onStepChange("basics")}
            className={buttonBase()}
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            Back to basics
          </button>
          <button
            type="button"
            onClick={() => onStepChange("message")}
            className={buttonBase(true)}
          >
            Continue to message
            <span className="material-symbols-outlined text-[16px]">
              arrow_forward
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function MessageStep({
  campaign,
  recipients,
  drafts,
  senderAccounts,
  canManage,
  isDemoMode,
  onRefresh,
  onSuccess,
  onStepChange,
}: {
  campaign: CampaignDetail;
  recipients: CampaignRecipient[];
  drafts: Record<string, MessageDraft | null>;
  senderAccounts: SenderAccount[];
  canManage: boolean;
  isDemoMode: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onStepChange: (step: PrepStep | "activity") => void;
}) {
  const messageRecipients = useMemo(
    () => recipients.filter((recipient) => recipient.status !== "excluded"),
    [recipients]
  );
  const approvedRecipients = useMemo(
    () => recipients.filter((recipient) => recipient.status === "approved"),
    [recipients]
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    messageRecipients[0]?.id ?? null
  );
  const [editorDirty, setEditorDirty] = useState(false);
  const [navError, setNavError] = useState<string | null>(null);
  const activeRecipient =
    messageRecipients.find((recipient) => recipient.id === selectedId) ??
    messageRecipients[0] ??
    null;
  const sender = campaign.sender_account_id
    ? senderAccounts.find((item) => item.id === campaign.sender_account_id) ??
      null
    : null;

  if (messageRecipients.length === 0) {
    return (
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 text-center">
        <span className="material-symbols-outlined text-2xl text-outline">
          mail
        </span>
        <p className="mt-2 text-sm font-semibold text-on-surface">
          No eligible recipients for messages yet
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-on-surface-variant">
          Add and approve at least one recipient in Audience before preparing a
          message.
        </p>
        <button
          type="button"
          onClick={() => onStepChange("audience")}
          className={`${buttonBase(true)} mt-4`}
        >
          Go to audience
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-bold text-on-surface">
          Review the message Clientol will send
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          Clientol sends the approved message on your behalf and personalises
          follow-ups with your business and prospect details. Review the
          prepared message below. Editing is optional where your role allows it.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {messageRecipients.map((recipient) => {
            const draft = drafts[recipient.id];
            const ready = Boolean(
              draft?.subject.trim() && draft?.body.trim()
            );
            const active = activeRecipient?.id === recipient.id;
            const label = ready
              ? "Ready"
              : recipient.status === "pending_review"
                ? "Review needed"
                : "Missing";
            return (
              <button
                key={recipient.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (
                    editorDirty &&
                    recipient.id !== activeRecipient?.id &&
                    !window.confirm(
                      "Discard unsaved message changes and switch recipient?"
                    )
                  ) {
                    return;
                  }
                  setEditorDirty(false);
                  setNavError(null);
                  setSelectedId(recipient.id);
                }}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold ${
                  active
                    ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                    : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {recipient.recipient_name}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                    ready
                      ? "bg-secondary-container text-on-secondary-container"
                      : label === "Review needed"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-error-container/30 text-error"
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {activeRecipient ? (
        <RecipientMessageEditor
          key={activeRecipient.id}
          campaign={campaign}
          recipient={activeRecipient}
          draft={drafts[activeRecipient.id] ?? null}
          approvedRecipients={approvedRecipients}
          sender={sender}
          canManage={canManage}
          isDemoMode={isDemoMode}
          onRefresh={onRefresh}
          onSuccess={onSuccess}
          onDirtyChange={setEditorDirty}
        />
      ) : null}

      {navError ? (
        <p
          role="alert"
          className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
        >
          {navError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onStepChange("audience")}
          className={buttonBase()}
        >
          <span className="material-symbols-outlined text-[16px]">
            arrow_back
          </span>
          Back to audience
        </button>
        <button
          type="button"
          onClick={() => {
            if (editorDirty) {
              setNavError(
                "Save or discard the current message edits before continuing to review."
              );
              return;
            }
            setNavError(null);
            onStepChange("review");
          }}
          className={buttonBase(true)}
        >
          Continue to review
          <span className="material-symbols-outlined text-[16px]">
            arrow_forward
          </span>
        </button>
      </div>
    </div>
  );
}

function RecipientMessageEditor({
  campaign,
  recipient,
  draft,
  approvedRecipients,
  sender,
  canManage,
  isDemoMode,
  onRefresh,
  onSuccess,
  onDirtyChange,
}: {
  campaign: CampaignDetail;
  recipient: CampaignRecipient;
  draft: MessageDraft | null;
  approvedRecipients: CampaignRecipient[];
  sender: SenderAccount | null;
  canManage: boolean;
  isDemoMode: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { api, workspace } = useWorkspace();
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [format, setFormat] = useState<CampaignMessageFormat>(
    draft?.body_format ?? "plain_text"
  );
  const [saving, setSaving] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);
  const [confirmApplyAll, setConfirmApplyAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editable = canManage && isCampaignEditableStatus(campaign.status);
  const initialSubject = draft?.subject ?? "";
  const initialBody = draft?.body ?? "";
  const initialFormat = draft?.body_format ?? "plain_text";
  const dirty =
    subject !== initialSubject ||
    body !== initialBody ||
    format !== initialFormat;

  const updateSubject = (value: string) => {
    setSubject(value);
    onDirtyChange(
      value !== initialSubject ||
        body !== initialBody ||
        format !== initialFormat
    );
  };
  const updateBody = (value: string) => {
    setBody(value);
    onDirtyChange(
      subject !== initialSubject ||
        value !== initialBody ||
        format !== initialFormat
    );
  };
  const updateFormat = (value: CampaignMessageFormat) => {
    setFormat(value);
    onDirtyChange(
      subject !== initialSubject ||
        body !== initialBody ||
        value !== initialFormat
    );
  };

  const saveCurrent = async () => {
    if (!workspace || saving || applyingAll) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await api.put<MessageDraft>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients/${recipient.id}/message-draft`,
        {
          subject,
          body,
          body_format: format,
          status: subject.trim() && body.trim() ? "ready" : "draft",
        }
      );
      setSubject(saved.subject);
      setBody(saved.body);
      setFormat(saved.body_format);
      onDirtyChange(false);
      await onRefresh();
      onSuccess(
        saved.status === "ready"
          ? `Message ready for ${recipient.recipient_name}.`
          : `Empty message saved as a draft for ${recipient.recipient_name}. A subject and body are required before launch.`
      );
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save the message draft."));
    } finally {
      setSaving(false);
    }
  };

  const applyToAll = async () => {
    if (!workspace || applyingAll || saving) return;
    if (!subject.trim() || !body.trim()) {
      setError("Enter a subject and message body before applying to all recipients.");
      return;
    }
    setApplyingAll(true);
    setError(null);
    let savedCount = 0;
    const errors: string[] = [];
    for (const target of approvedRecipients) {
      try {
        await api.put<MessageDraft>(
          `/workspaces/${workspace.id}/campaigns/${campaign.id}/recipients/${target.id}/message-draft`,
          {
            subject,
            body,
            body_format: format,
            status: "ready",
          }
        );
        savedCount += 1;
      } catch (applyError) {
        errors.push(
          `${target.recipient_name}: ${formatApiError(applyError, "Unable to save message.")}`
        );
      }
    }
    setConfirmApplyAll(false);
    if (savedCount > 0) {
      onDirtyChange(false);
      await onRefresh();
      onSuccess(
        `Message applied to ${savedCount} approved recipient${savedCount === 1 ? "" : "s"}.`
      );
    }
    if (errors.length > 0) setError(errors.join(" "));
    setApplyingAll(false);
  };

  const ready = Boolean(subject.trim() && body.trim());
  const senderLabel = sender
    ? formatSenderIdentity(sender) ?? "Clientol sending identity"
    : "Clientol has not finished preparing a sending identity";

  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-on-surface">
            Message for {recipient.recipient_name}
          </h3>
          <p className="mt-0.5 text-[11px] text-on-surface-variant">
            {recipient.email}
            {recipient.organisation_name
              ? ` · ${recipient.organisation_name}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${RECIPIENT_STATUS_STYLES[recipient.status]}`}
          >
            {recipientStatusLabel(recipient.status)}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              ready
                ? "bg-secondary-container text-on-secondary-container"
                : "bg-error-container/30 text-error"
            }`}
          >
            {ready ? "Message ready" : "Subject and body required"}
          </span>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
        >
          {error}
        </p>
      ) : null}

      {!editable ? (
        <p className="mt-3 rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
          {canManage
            ? "Messages cannot be edited after sending has started."
            : "Clientol manages message customisation for your role. You can review the prepared message and approve or cancel the campaign in Review."}
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        <div>
          <label className={labelClass} htmlFor="message-subject">
            Subject
          </label>
          <input
            id="message-subject"
            value={subject}
            onChange={(event) => updateSubject(event.target.value)}
            disabled={!editable || saving || applyingAll}
            className={inputClass}
            placeholder="Short, specific subject line"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="message-body">
            Message body
          </label>
          <textarea
            id="message-body"
            value={body}
            onChange={(event) => updateBody(event.target.value)}
            disabled={!editable || saving || applyingAll}
            rows={8}
            className={inputClass}
            placeholder="Write the message for this recipient."
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="message-format">
            Body format
          </label>
          <select
            id="message-format"
            value={format}
            onChange={(event) =>
              updateFormat(event.target.value as CampaignMessageFormat)
            }
            disabled={!editable || saving || applyingAll}
            className={`${inputClass} max-w-xs`}
          >
            <option value="plain_text">Plain text</option>
            <option value="html">HTML</option>
          </select>
        </div>
        <p className="text-[10px] leading-relaxed text-outline">
          Personalisation variables are only defined for follow-up templates.
          Initial campaign message text is saved and sent as written.
        </p>
      </div>

      {editable ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void saveCurrent()}
            disabled={saving || applyingAll || (!dirty && Boolean(draft))}
            className={buttonBase(true)}
          >
            {saving ? "Saving…" : "Save message draft"}
          </button>
          {approvedRecipients.length > 1 &&
          recipient.status === "approved" ? (
            confirmApplyAll ? (
              <>
                <span className="text-[10px] text-on-surface-variant">
                  Replace drafts for {approvedRecipients.length} approved
                  recipients?
                </span>
                <button
                  type="button"
                  onClick={() => void applyToAll()}
                  disabled={applyingAll}
                  className={buttonBase(true)}
                >
                  {applyingAll ? "Applying…" : "Confirm apply"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmApplyAll(false)}
                  disabled={applyingAll}
                  className={buttonBase()}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmApplyAll(true)}
                disabled={saving || applyingAll || !ready}
                className={buttonBase()}
              >
                Use this message for all approved recipients
              </button>
            )
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
          Preview
        </p>
        <p className="mt-1 break-words text-[11px] text-on-surface-variant">
          <strong className="font-semibold text-on-surface">To:</strong>{" "}
          {recipient.recipient_name} &lt;{recipient.email}&gt;
        </p>
        <p className="break-words text-[11px] text-on-surface-variant">
          <strong className="font-semibold text-on-surface">From:</strong>{" "}
          {senderLabel}
          {isDemoMode ? " (simulated demo sending)" : ""}
        </p>
        <p className="mt-2 break-words text-xs font-bold text-on-surface">
          {subject.trim() || "No subject yet"}
        </p>
        {format === "html" ? (
          <>
            <p className="mt-1 text-[10px] text-amber-800">
              HTML source preview only; rendered rich preview is not available
              in this view.
            </p>
            <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-surface-container-lowest p-2 text-[11px] text-on-surface-variant">
              {body.trim() || "No message body yet"}
            </pre>
          </>
        ) : (
          <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-on-surface-variant">
            {body.trim() || "No message body yet"}
          </p>
        )}
      </div>
    </section>
  );
}

function ReviewStep({
  campaign,
  recipients,
  approvals,
  drafts,
  followUpSequence,
  followUpProgress,
  senderAccounts,
  execution,
  canManage,
  canApprove,
  canActivate,
  canCancel,
  isDemoMode,
  creditBalance,
  onStepChange,
  onRefresh,
  onSuccess,
}: {
  campaign: CampaignDetail;
  recipients: CampaignRecipient[];
  approvals: CampaignApproval[];
  drafts: Record<string, MessageDraft | null>;
  followUpSequence: FollowUpSequence | null;
  followUpProgress: FollowUpProgress[];
  senderAccounts: SenderAccount[];
  execution: CampaignExecution | null;
  canManage: boolean;
  canApprove: boolean;
  canActivate: boolean;
  canCancel: boolean;
  isDemoMode: boolean;
  creditBalance: number | null;
  onStepChange: (step: PrepStep | "activity") => void;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
}) {
  const { api, workspace } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approvalComment, setApprovalComment] = useState("");
  const [confirmLaunch, setConfirmLaunch] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const counts = useMemo(
    () => countCampaignRecipients(recipients),
    [recipients]
  );
  const pendingRecipients = recipients.filter(
    (recipient) => recipient.status === "pending_review"
  );
  const approvedRecipients = recipients.filter(
    (recipient) => recipient.status === "approved"
  );
  const missingDraftRecipients = approvedRecipients.filter((recipient) => {
    const draft = drafts[recipient.id];
    return !draft?.subject.trim() || !draft?.body.trim();
  });
  const excludedCount = counts.excluded;
  const sender = campaign.sender_account_id
    ? senderAccounts.find((item) => item.id === campaign.sender_account_id) ??
      null
    : null;
  const connectedSenders = senderAccounts.filter(
    (account) =>
      account.account_status === "active" &&
      account.connection_status === "connected"
  );
  const senderReadiness = getManagedSenderReadiness(senderAccounts, isDemoMode);
  const senderIdentity = sender
    ? formatSenderIdentity(sender) ?? "Clientol sending identity"
    : senderReadiness.identityLabel;
  const followUpSteps = followUpSequence
    ? [...followUpSequence.steps].sort((a, b) => a.position - b.position)
    : [];
  const maxMessagesPerProspect = 1 + followUpSteps.length;
  const followUpSchedule = followUpSteps.reduce<
    Array<{
      position: number;
      delaySeconds: number;
      expectedDay: number | null;
      subject: string;
    }>
  >((schedule, step, index) => {
    const previousDelay =
      schedule[index - 1]?.delaySeconds !== undefined
        ? schedule
            .slice(0, index)
            .reduce((total, item) => total + item.delaySeconds, 0)
        : 0;
    const cumulativeDelaySeconds = previousDelay + step.delay_seconds;
    const expectedDay =
      cumulativeDelaySeconds % 86_400 === 0
        ? 1 + cumulativeDelaySeconds / 86_400
        : null;
    return [
      ...schedule,
      {
        position: index + 1,
        delaySeconds: step.delay_seconds,
        expectedDay,
        subject: step.subject_template,
      },
    ];
  }, []);

  const prepIssues: string[] = [];
  if (!campaign.name.trim()) prepIssues.push("Campaign name is required.");
  if (recipients.length === 0) {
    prepIssues.push("Add at least one prospect before submitting.");
  }
  if (pendingRecipients.length > 0) {
    prepIssues.push(
      `Review pending prospects before submitting: ${pendingRecipients
        .slice(0, 3)
        .map((recipient) => recipient.recipient_name)
        .join(", ")}${pendingRecipients.length > 3 ? "…" : ""}.`
    );
  }
  if (recipients.length > 0 && approvedRecipients.length === 0) {
    prepIssues.push("At least one eligible recipient is required.");
  }
  if (missingDraftRecipients.length > 0) {
    prepIssues.push(
      `A prepared message is required for every eligible recipient. Missing for ${missingDraftRecipients
        .slice(0, 3)
        .map((recipient) => recipient.recipient_name)
        .join(", ")}${missingDraftRecipients.length > 3 ? "…" : ""}.`
    );
  }

  const launchIssues: string[] = [];
  if (!sender) {
    launchIssues.push(
      "Clientol has not finished preparing your sending identity yet. Sending will stay unavailable until setup is complete."
    );
  } else {
    if (sender.account_status !== "active") {
      launchIssues.push(
        "Sending is restricted for this campaign while Clientol reviews the sending identity."
      );
    }
    if (sender.connection_status !== "connected") {
      launchIssues.push(
        "Clientol is still preparing the sending identity. Sending will stay unavailable until it is ready."
      );
    }
    if (!isDemoMode && String(sender.identity_status) !== "verified") {
      launchIssues.push(
        "Clientol is still preparing managed sending for this workspace. Sending will stay unavailable until setup is complete."
      );
    }
  }

  const blockingItems = [...prepIssues];
  if (campaign.status === "approved") blockingItems.push(...launchIssues);
  const readinessStatus =
    prepIssues.length > 0
      ? {
          label: "Needs attention",
          tone: "border-amber-200 bg-amber-50 text-amber-900",
          summary:
            "Resolve the items below before submitting the campaign for approval.",
        }
      : campaign.status === "draft"
        ? {
            label: "Ready for approval",
            tone: "border-primary/25 bg-primary-fixed/30 text-on-surface",
            summary:
              "Everything is ready. Review the campaign, then send it for approval. Nothing is sent yet.",
          }
        : campaign.status === "in_review"
          ? {
              label: "Waiting for approval",
              tone: "border-amber-200 bg-amber-50 text-amber-900",
              summary:
                "Approve this campaign before Clientol sends anything.",
            }
          : launchIssues.length > 0
            ? {
                label: "Sending unavailable",
                tone: "border-error/25 bg-error-container/20 text-error",
                summary: readinessSummaryForIssues(launchIssues),
              }
            : {
                label: "Ready to send",
                tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
                summary:
                  "The campaign is approved and Clientol is ready to send it.",
              };

  const firstDraft = approvedRecipients
    .map((recipient) => ({ recipient, draft: drafts[recipient.id] }))
    .find((item) => item.draft?.subject || item.draft?.body);

  const assignAvailableSender = async () => {
    if (!workspace || !canManage || busy || connectedSenders.length === 0) return;
    setBusy("assign-sender");
    setError(null);
    try {
      await api.put<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/sender-account`,
        { sender_account_id: connectedSenders[0].id }
      );
      await onRefresh();
      onSuccess("Clientol sending identity selected for this campaign.");
    } catch (assignError) {
      setError(
        formatApiError(assignError, "Unable to assign the sending identity.")
      );
    } finally {
      setBusy(null);
    }
  };

  const submitForReview = async () => {
    if (!workspace || busy) return;
    setBusy("submit");
    setError(null);
    try {
      await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/submit-review`,
        {}
      );
      await onRefresh();
      onSuccess("Campaign submitted for review. Nothing has been sent.");
    } catch (submitError) {
      setError(
        formatApiError(submitError, "Unable to submit the campaign for review.")
      );
    } finally {
      setBusy(null);
    }
  };

  const approveCampaign = async () => {
    if (!workspace || busy) return;
    setBusy("approve");
    setError(null);
    try {
      await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/approve`,
        { comment: approvalComment.trim() || null }
      );
      setApprovalComment("");
      await onRefresh();
      onSuccess(
        "Campaign revision approved. You can review launch readiness now."
      );
    } catch (approveError) {
      setError(
        formatApiError(approveError, "Unable to approve the campaign.")
      );
    } finally {
      setBusy(null);
    }
  };

  const rejectCampaign = async () => {
    if (!workspace || busy) return;
    setBusy("reject");
    setError(null);
    try {
      await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/reject`,
        { comment: approvalComment.trim() || null }
      );
      setApprovalComment("");
      await onRefresh();
      onSuccess("Campaign returned to draft.");
    } catch (rejectError) {
      setError(
        formatApiError(rejectError, "Unable to return the campaign to draft.")
      );
    } finally {
      setBusy(null);
    }
  };

  const launchCampaign = async () => {
    if (!workspace || busy) return;
    setBusy("launch");
    setError(null);
    try {
      await api.post<CampaignExecution>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/activate`,
        {}
      );
      let processWarning: string | null = null;
      if (isDemoMode) {
        try {
          await api.post<{ processed_count: number }>(
            `/workspaces/${workspace.id}/campaigns/${campaign.id}/execution/process`,
            { limit: 20 }
          );
        } catch (processError) {
          processWarning = formatApiError(
            processError,
            "Simulated demo sending could not be processed automatically."
          );
        }
      }
      setConfirmLaunch(false);
      await onRefresh();
      onSuccess(
        isDemoMode
          ? processWarning
            ? `Simulated campaign launched, but processing reported: ${processWarning}`
            : "Simulated demo campaign launched and delivery attempts processed."
          : "Campaign approved. Clientol will queue the messages for sending; acceptance by the email service is not inbox delivery."
      );
      onStepChange("activity");
    } catch (launchError) {
      setConfirmLaunch(false);
      setError(formatApiError(launchError, "Unable to launch the campaign."));
      await onRefresh();
    } finally {
      setBusy(null);
    }
  };

  const cancelCampaign = async () => {
    if (!workspace || busy) return;
    setBusy("cancel");
    setError(null);
    try {
      await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/cancel`,
        {}
      );
      setConfirmCancel(false);
      await onRefresh();
      onSuccess("Campaign cancelled.");
    } catch (cancelError) {
      setError(formatApiError(cancelError, "Unable to cancel the campaign."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <section
        className={`rounded-2xl border p-4 sm:p-5 ${readinessStatus.tone}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              Campaign readiness
            </p>
            <h3 className="mt-0.5 text-base font-extrabold">
              {readinessStatus.label}
            </h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed">
              {readinessStatus.summary}
            </p>
          </div>
          <span className="rounded-full bg-white/60 px-2.5 py-1 text-[10px] font-bold">
            {approvedRecipients.length} eligible recipient
            {approvedRecipients.length === 1 ? "" : "s"}
          </span>
        </div>

        {blockingItems.length > 0 ? (
          <div className="mt-3 rounded-xl border border-current/15 bg-white/45 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider">
              Blocking items
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed">
              {blockingItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {launchIssues.length > 0 && campaign.status !== "approved" ? (
          <div className="mt-3 rounded-xl border border-current/15 bg-white/45 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider">
              Before launch
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed">
              {launchIssues.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
        >
          {error}
        </p>
      ) : null}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-bold text-on-surface">Campaign review</h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          Review what Clientol will send on your behalf before approving.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Campaign
            </p>
            <p className="mt-1 break-words text-xs font-bold text-on-surface">
              {campaign.name}
            </p>
            {campaign.description ? (
              <p className="mt-1 break-words text-[11px] leading-relaxed text-on-surface-variant">
                {campaign.description}
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Prospects and eligibility
            </p>
            <p className="mt-1 text-xs font-bold text-on-surface">
              {recipients.length} selected · {approvedRecipients.length} eligible
            </p>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              {counts.pendingReview} need review · {excludedCount} excluded
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                Clientol sending identity
              </p>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${managedStatusClasses(senderReadiness.status)}`}
              >
                {senderReadiness.label}
              </span>
            </div>
            <p className="mt-1 break-words text-xs font-bold text-on-surface">
              {senderIdentity ??
                "Clientol is still preparing a sending identity for this workspace"}
            </p>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Clientol manages the sender setup and sends approved campaigns.
            </p>
            {!sender &&
            canManage &&
            isCampaignEditableStatus(campaign.status) &&
            connectedSenders.length > 0 ? (
              <button
                type="button"
                onClick={() => void assignAvailableSender()}
                disabled={busy !== null}
                className={`${buttonBase()} mt-2`}
              >
                {busy === "assign-sender"
                  ? "Selecting…"
                  : "Use Clientol sending identity"}
              </button>
            ) : null}
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Personalised email preview
            </p>
            <p className="mt-1 text-xs font-bold text-on-surface">
              {Math.max(0, approvedRecipients.length - missingDraftRecipients.length)} of{" "}
              {approvedRecipients.length} eligible messages ready
            </p>
            {firstDraft?.draft ? (
              <div className="mt-1.5 rounded-lg bg-surface-container-lowest px-2.5 py-2">
                <p className="break-words text-[11px] font-bold text-on-surface">
                  {firstDraft.draft.subject || "No subject"}
                </p>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-on-surface-variant">
                  {firstDraft.draft.body || "No message body"}
                </p>
                <p className="mt-1 text-[10px] text-outline">
                  Preview for {firstDraft.recipient.recipient_name}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-on-surface-variant">
                No prepared message preview yet.
              </p>
            )}
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                Follow-up schedule
              </p>
              <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                Maximum {maxMessagesPerProspect} message
                {maxMessagesPerProspect === 1 ? "" : "s"} per prospect
              </span>
            </div>
            <ol className="mt-2 space-y-1.5 text-[11px] text-on-surface-variant">
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2">
                <span className="font-semibold text-on-surface">
                  Day 1 · Initial email
                </span>
                <span>Sent after you approve the campaign</span>
              </li>
              {followUpSchedule.map((step, index) => (
                <li
                  key={step.position}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2"
                >
                  <span className="min-w-0 font-semibold text-on-surface">
                    Follow-up {index + 1}
                    <span className="ml-1 font-normal text-on-surface-variant">
                      · {step.subject}
                    </span>
                  </span>
                  <span>
                    {step.expectedDay !== null
                      ? `Day ${step.expectedDay} · `
                      : ""}
                    {formatFollowUpDelay(step.delaySeconds)} after previous email
                    accepted
                  </span>
                </li>
              ))}
            </ol>
            {!followUpSequence ? (
              <p className="mt-2 text-[11px] text-on-surface-variant">
                Follow-up schedule is not available for this campaign.
              </p>
            ) : followUpSteps.length === 0 ? (
              <p className="mt-2 text-[11px] text-on-surface-variant">
                No follow-ups are configured for this campaign. Only the initial
                email will be sent.
              </p>
            ) : null}
            <p className="mt-2 text-[10px] leading-relaxed text-outline">
              Clientol stops remaining follow-ups when a reply, opt-out, hard
              bounce, eligibility issue, manual exclusion or the end of the
              sequence is recorded. Clientol never negotiates or sends
              autonomous replies.
            </p>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <p>
              <strong className="font-semibold text-on-surface">
                Estimated credit cost:
              </strong>{" "}
              {isDemoMode
                ? "Not exposed by the demo credit API. No credit cost is simulated or deducted."
                : "Not exposed by the current API. No estimate is invented."}
            </p>
            <p>
              <strong className="font-semibold text-on-surface">
                Available credit balance:
              </strong>{" "}
              {isDemoMode && creditBalance !== null
                ? `${creditBalance.toLocaleString("en-US")} demo credits`
                : "Not available in this session"}
            </p>
          </div>
          <Link
            href="/settings#billing"
            className="mt-1 inline-flex font-bold text-primary hover:underline"
          >
            View plans &amp; credits
          </Link>
        </div>

        {!isDemoMode ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
            Clientol-managed sending is not connected in this production
            environment yet. Campaign preparation can still be saved, but launch
            stays unavailable until managed sending is ready.
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
            Demo mode: approval, sending and delivery processing are simulated.
            No real email is sent and no external service is called.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-bold text-on-surface">
          Approval and sending
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          Approval applies to this campaign and Clientol sending identity.
          Changes need approval again. Clientol only sends after you approve.
        </p>

        {campaign.status === "draft" ? (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            {canManage ? (
              <button
                type="button"
                onClick={() => void submitForReview()}
                disabled={busy !== null || prepIssues.length > 0}
                className={buttonBase(true)}
              >
                {busy === "submit"
                  ? "Submitting…"
                  : "Send for approval"}
              </button>
            ) : (
              <p className="text-[11px] text-on-surface-variant">
                Your role can review the campaign but cannot send it for approval.
              </p>
            )}
            {prepIssues.length > 0 && canManage ? (
              <p className="text-[11px] text-amber-800">
                Resolve blocking preparation items before submitting.
              </p>
            ) : null}
          </div>
        ) : null}

        {campaign.status === "in_review" ? (
          <div className="mt-3 space-y-3">
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              An authorised approver must approve this revision before launch.
              The backend rejects self-approval by the campaign creator in
              production.
              {isDemoMode
                ? " Demo mode simulates approval through the current account."
                : ""}
            </p>
            {canApprove ? (
              <>
                <div>
                  <label
                    className={labelClass}
                    htmlFor="approval-comment"
                  >
                    Approval or rejection comment (optional)
                  </label>
                  <input
                    id="approval-comment"
                    value={approvalComment}
                    onChange={(event) =>
                      setApprovalComment(event.target.value)
                    }
                    className={inputClass}
                    placeholder="Optional review note"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void approveCampaign()}
                    disabled={busy !== null}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:opacity-50"
                  >
                    {busy === "approve"
                      ? "Approving…"
                      : "Approve campaign"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void rejectCampaign()}
                    disabled={busy !== null}
                    className={buttonBase()}
                  >
                    {busy === "reject" ? "Returning…" : "Return to draft"}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-on-surface-variant">
                Waiting for an authorised approver.
              </p>
            )}
          </div>
        ) : null}

        {campaign.status === "approved" ? (
          <div className="mt-3 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-on-surface-variant">
                {launchIssues.length > 0
                  ? "Resolve the launch requirements above before sending."
                  : isDemoMode
                    ? "Ready for simulated demo launch."
                    : "Ready for Clientol to send."}
              </p>
              {canActivate ? (
                <button
                  type="button"
                  onClick={() => setConfirmLaunch(true)}
                  disabled={busy !== null || launchIssues.length > 0}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    send
                  </span>
                  {isDemoMode
                    ? "Launch simulated campaign"
                    : "Launch campaign"}
                </button>
              ) : (
                <p className="text-[11px] text-on-surface-variant">
                  Read-only: your role cannot activate campaigns.
                </p>
              )}
            </div>
            {execution ? (
              <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
                An execution already exists for this campaign. Open activity to
                monitor progress.
              </p>
            ) : null}
          </div>
        ) : null}

        {campaign.status !== "approved" && launchIssues.length > 0 ? (
          <p className="mt-3 text-[11px] leading-relaxed text-on-surface-variant">
            Launch requirements will be checked again after approval.
          </p>
        ) : null}

        {approvals.length > 0 ? (
          <details className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <summary className="cursor-pointer text-xs font-bold text-on-surface">
              Approval history ({approvals.length})
            </summary>
            <ul className="mt-2 space-y-1.5">
              {approvals.map((approval) => (
                <li
                  key={approval.id}
                  className="rounded-lg bg-surface-container-lowest px-2.5 py-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold uppercase text-on-surface">
                      {approval.status}
                    </span>
                    <span className="text-on-surface-variant">
                      Revision {approval.campaign_revision} ·{" "}
                      {formatOutreachDateTime(approval.decided_at)}
                    </span>
                  </div>
                  {approval.comment ? (
                    <p className="mt-1 text-on-surface-variant">
                      {approval.comment}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {canCancel && !confirmCancel ? (
          <div className="mt-4 border-t border-outline-variant/20 pt-3">
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              disabled={busy !== null}
              className={buttonBase(false, true)}
            >
              Cancel campaign
            </button>
          </div>
        ) : null}
        {confirmCancel ? (
          <div className="mt-4 rounded-xl border border-error/25 bg-error-container/20 p-3">
            <p className="text-xs font-bold text-error">
              Cancel this campaign?
            </p>
            <p className="mt-1 text-[11px] text-on-surface-variant">
              Cancelling cannot be undone and no messages will be sent.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void cancelCampaign()}
                disabled={busy !== null}
                className={buttonBase(false, true)}
              >
                {busy === "cancel" ? "Cancelling…" : "Confirm cancel"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                disabled={busy !== null}
                className={buttonBase()}
              >
                Keep campaign
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {followUpSequence ? (
        <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-on-surface">
            Follow-up sequence · up to {1 + followUpSequence.steps.length} message
            {1 + followUpSequence.steps.length === 1 ? "" : "s"} per prospect
          </summary>
          <div className="mt-3">
            <FollowUpSequenceEditor
              campaignId={campaign.id}
              campaignStatus={campaign.status}
              sequence={followUpSequence}
              progressCount={followUpProgress.length}
              canManage={canManage}
              onSaved={async () => {
                await onRefresh();
              }}
              onSuccess={onSuccess}
            />
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onStepChange("message")}
          className={buttonBase()}
        >
          <span className="material-symbols-outlined text-[16px]">
            arrow_back
          </span>
          Back to message
        </button>
        <Link href="/outreach" className={buttonBase()}>
          Save and return to campaigns
        </Link>
      </div>

      {confirmLaunch ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            aria-label="Close launch confirmation"
            onClick={() => {
              if (busy !== "launch") setConfirmLaunch(false);
            }}
            disabled={busy === "launch"}
            className="absolute inset-0 bg-on-surface/50 backdrop-blur-sm"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm campaign launch"
            className="relative z-10 w-full max-w-md rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 shadow-2xl"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
              Approval confirmation
            </p>
            <h3 className="mt-0.5 text-base font-bold text-on-surface">
              Start sending {campaign.name}?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
              Clientol will send this approved campaign to{" "}
              <strong className="text-on-surface">
                {approvedRecipients.length} eligible recipient
                {approvedRecipients.length === 1 ? "" : "s"}
              </strong>
              .{" "}
              {isDemoMode
                ? "This is a simulated demo launch — no real email is sent, and queued attempts are processed in demo state."
                : "Messages will be queued for Clientol-managed sending. Acceptance by the email service is not a guarantee of inbox delivery."}
            </p>
            <div className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
              <p>
                Clientol sending identity:{" "}
                <strong className="text-on-surface">
                  {senderIdentity ??
                    "Clientol is still preparing a sending identity"}
                </strong>
              </p>
              <p className="mt-1">
                No email is sent when a draft is saved. Sending starts only
                after this confirmation.
              </p>
            </div>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmLaunch(false)}
                disabled={busy === "launch"}
                className={buttonBase()}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void launchCampaign()}
                disabled={busy !== null}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
              >
                {busy === "launch"
                  ? "Launching…"
                  : isDemoMode
                    ? "Start simulated campaign"
                    : "Start campaign"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
