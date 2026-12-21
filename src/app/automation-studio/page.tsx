"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { canApproveWorkflows, canExecuteWorkflows, canManageWorkflows, canReadWorkflows } from "@/lib/permissions";
import type { AcquisitionPlan, Workflow, WorkflowExecution, WorkflowPlanProposal, WorkflowTemplate } from "@/lib/workflow-types";

type Notice = { kind: "success" | "error"; text: string } | null;
const errText = (e: unknown, f: string) => (e instanceof ApiError ? e.message || f : e instanceof Error ? e.message : f);
const fmt = (v?: string | null) => (v ? new Date(v).toLocaleString() : "?");

export default function AutomationStudioPage() {
  const { api, workspace } = useWorkspace();
  const role = workspace?.role;
  const canRead = canReadWorkflows(role);
  const canManage = canManageWorkflows(role);
  const canApprove = canApproveWorkflows(role);
  const canExecute = canExecuteWorkflows(role);

  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState("");
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [plans, setPlans] = useState<WorkflowPlanProposal[]>([]);
  const [selected, setSelected] = useState<Workflow | null>(null);
  const [executions, setExecutions] = useState<WorkflowExecution[]>([]);
  const [objective, setObjective] = useState("");
  const [plan, setPlan] = useState<WorkflowPlanProposal | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [templateKey, setTemplateKey] = useState("");
  const [stepsJson, setStepsJson] = useState("[]");

  const load = useCallback(async (selectId?: string | null) => {
    if (!workspace || !canRead) return;
    const [tpl, wfs, pls] = await Promise.all([
      api.get<WorkflowTemplate[]>(`/workspaces/${workspace.id}/workflow-templates`),
      api.get<Workflow[]>(`/workspaces/${workspace.id}/workflows?limit=100`),
      api.get<WorkflowPlanProposal[]>(`/workspaces/${workspace.id}/workflow-plans`),
    ]);
    setTemplates(tpl);
    setWorkflows(wfs);
    setPlans(pls);
    if (!templateKey && tpl[0]) setTemplateKey(tpl[0].key);
    const id = selectId ?? selected?.id ?? wfs[0]?.id ?? null;
    if (id) {
      const [detail, ex] = await Promise.all([
        api.get<Workflow>(`/workspaces/${workspace.id}/workflows/${id}`),
        api.get<WorkflowExecution[]>(`/workspaces/${workspace.id}/workflows/${id}/executions?limit=50`),
      ]);
      setSelected(detail);
      setExecutions(ex);
      setName(detail.name);
      setDescription(detail.description || "");
      setStepsJson(JSON.stringify((detail.steps || []).map((s) => ({ action_type: s.action_type, label: s.label, config: s.config || {}, conditions: s.conditions || [] })), null, 2));
    } else {
      setSelected(null);
      setExecutions([]);
    }
  }, [api, workspace, canRead, selected?.id, templateKey]);

  useEffect(() => { void load().catch((e) => setNotice({ kind: "error", text: errText(e, "Unable to load workflows.") })); }, [workspace?.id]); // eslint-disable-line

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setNotice(null);
    try { await fn(); } catch (e) { setNotice({ kind: "error", text: errText(e, `Unable to ${label}.`) }); } finally { setBusy(""); }
  }

  const createFromTemplate = () => run("create workflow", async () => {
    if (!workspace) return;
    const tpl = templates.find((t) => t.key === templateKey);
    const created = await api.post<Workflow>(`/workspaces/${workspace.id}/workflows`, { name: name || tpl?.name || "Workflow", description: description || tpl?.description || null, template_key: templateKey, trigger_type: tpl?.trigger_type || "manual" });
    setNotice({ kind: "success", text: "Draft workflow created from template." });
    await load(created.id);
  });

  const save = () => run("save workflow", async () => {
    if (!workspace || !selected) return;
    const steps = JSON.parse(stepsJson);
    await api.patch(`/workspaces/${workspace.id}/workflows/${selected.id}`, { name, description, steps });
    setNotice({ kind: "success", text: "Workflow saved. Editing invalidates prior approval." });
    await load(selected.id);
  });

  const wfAction = (action: string) => run(action, async () => {
    if (!workspace || !selected) return;
    await api.post(`/workspaces/${workspace.id}/workflows/${selected.id}/${action}`, {});
    setNotice({ kind: "success", text: `Workflow ${action} completed.` });
    await load(selected.id);
  });

  const propose = () => run("generate plan", async () => {
    if (!workspace) return;
    const p = await api.post<WorkflowPlanProposal>(`/workspaces/${workspace.id}/workflow-plans/propose`, { objective });
    setPlan(p); setNotice({ kind: "success", text: "Plan proposed. Review before approval." }); await load(selected?.id);
  });

  const reviewPlan = (decision: "approve" | "reject") => run(`${decision} plan`, async () => {
    if (!workspace || !plan) return;
    const reviewed = await api.post<WorkflowPlanProposal>(`/workspaces/${workspace.id}/workflow-plans/${plan.id}/review`, { decision });
    setPlan(reviewed);
    setNotice({ kind: "success", text: decision === "approve" ? "Plan approved. A draft workflow was created (not activated, no sends)." : "Plan rejected." });
    await load(reviewed.workflow_id || selected?.id);
  });

  const execAction = (id: string, action: "pause" | "resume" | "cancel") => run(`${action} execution`, async () => {
    if (!workspace) return;
    await api.post(`/workspaces/${workspace.id}/workflow-executions/${id}/${action}`, {});
    await load(selected?.id);
  });

  if (!workspace) return <DashboardShell title="Automation Studio" subtitle="Workspace-scoped acquisition workflows"><p className="p-6 text-sm text-on-surface-variant">Select a workspace first.</p></DashboardShell>;
  if (!canRead) return <DashboardShell title="Automation Studio" subtitle="Workspace-scoped acquisition workflows"><p className="p-6 text-sm text-on-surface-variant">Your role does not have workflow read access.</p></DashboardShell>;

  return (
    <DashboardShell title="Automation Studio" subtitle="AI planning + editable workflow templates (approval required before activation/sending)">
      <div className="space-y-6">
        {notice ? <div className={`rounded-xl border px-4 py-3 text-sm ${notice.kind === "error" ? "border-error/20 bg-error-container/20 text-error" : "border-emerald-500/20 bg-emerald-500/10 text-emerald-800"}`}>{notice.text}</div> : null}

        <section className="grid gap-6 xl:grid-cols-2">
          <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-5">
            <h2 className="font-display text-lg font-bold">AI acquisition assistant</h2>
            <p className="mt-1 text-sm text-on-surface-variant">Returns a structured plan proposal. Approval creates a draft workflow only; no activation/sending.</p>
            <textarea className="mt-4 w-full rounded-xl border border-outline-variant/30 bg-white p-3 text-sm" rows={4} value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Describe your acquisition objective..." />
            <button disabled={!canManage || !objective.trim() || !!busy} onClick={propose} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === "generate plan" ? "Generating..." : "Generate plan"}</button>
            {!canManage ? <p className="mt-2 text-xs text-on-surface-variant">Manage permission required.</p> : null}
            {plan ? <PlanCard plan={plan} canApprove={canApprove} busy={busy} onApprove={() => reviewPlan("approve")} onReject={() => reviewPlan("reject")} /> : null}
          </div>

          <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-5">
            <h2 className="font-display text-lg font-bold">Editable workflow templates</h2>
            <p className="mt-1 text-sm text-on-surface-variant">Five backend templates. Create, then review/edit before approval.</p>
            <select className="mt-4 w-full rounded-xl border border-outline-variant/30 bg-white p-2 text-sm" value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
              {templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
            </select>
            {templates.find((t) => t.key === templateKey) ? <p className="mt-2 text-xs text-on-surface-variant">{templates.find((t) => t.key === templateKey)?.description}</p> : null}
            <input className="mt-3 w-full rounded-xl border border-outline-variant/30 bg-white p-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Workflow name" />
            <textarea className="mt-2 w-full rounded-xl border border-outline-variant/30 bg-white p-2 text-sm" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" />
            <button disabled={!canManage || !templateKey || !!busy} onClick={createFromTemplate} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create from template</button>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-4">
            <div className="flex items-center justify-between"><h2 className="font-display font-bold">Workflows</h2><button className="text-xs text-primary" onClick={() => void load()}>Refresh</button></div>
            <div className="mt-3 space-y-2">
              {workflows.length === 0 ? <p className="text-sm text-on-surface-variant">No workflows yet.</p> : workflows.map((wf) => (
                <button key={wf.id} onClick={() => void load(wf.id)} className={`w-full rounded-xl border p-3 text-left ${selected?.id === wf.id ? "border-primary/30 bg-primary-fixed/20" : "border-outline-variant/15 bg-surface-container-low"}`}>
                  <div className="flex justify-between gap-2"><span className="text-sm font-semibold">{wf.name}</span><span className="text-[10px] uppercase text-on-surface-variant">{wf.status}</span></div>
                  <div className="mt-1 text-xs text-on-surface-variant">Rev {wf.revision} ? {wf.trigger_type}</div>
                </button>
              ))}
            </div>
            <h3 className="mt-5 text-sm font-semibold">Recent AI plans</h3>
            <div className="mt-2 space-y-2">
              {plans.slice(0, 5).map((p) => (
                <button key={p.id} onClick={() => setPlan(p)} className="w-full rounded-lg border border-outline-variant/10 p-2 text-left text-xs">
                  <div className="line-clamp-2 font-medium">{p.objective}</div>
                  <div className="mt-1 uppercase text-on-surface-variant">{p.status}{p.workflow_id ? " ? draft created" : ""}</div>
                </button>
              ))}
              {plans.length === 0 ? <p className="text-xs text-on-surface-variant">No plan proposals yet.</p> : null}
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-5">
              {!selected ? <p className="text-sm text-on-surface-variant">Select a workflow.</p> : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold">{selected.name}</h2>
                      <p className="text-sm text-on-surface-variant">{selected.description || "No description."}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-on-surface-variant">
                        <span className="rounded-full bg-surface-container-low px-2 py-1">Status: {selected.status}</span>
                        <span className="rounded-full bg-surface-container-low px-2 py-1">Trigger: {selected.trigger_type}</span>
                        <span className="rounded-full bg-surface-container-low px-2 py-1">Revision: {selected.revision}</span>
                        <span className="rounded-full bg-surface-container-low px-2 py-1">Approved rev: {selected.approved_revision ?? "none"}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canManage ? <button disabled={!!busy} onClick={() => wfAction("submit")} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Submit</button> : null}
                      {canApprove ? <button disabled={!!busy} onClick={() => wfAction("approve")} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Approve</button> : null}
                      {canApprove ? <button disabled={!!busy} onClick={() => wfAction("reject")} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Reject</button> : null}
                      {canApprove ? <button disabled={!!busy} onClick={() => wfAction("activate")} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white">Activate</button> : null}
                      {canApprove ? <button disabled={!!busy} onClick={() => wfAction("pause")} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Pause</button> : null}
                      {canApprove ? <button disabled={!!busy} onClick={() => wfAction("resume")} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Resume</button> : null}
                      {canManage ? <button disabled={!!busy} onClick={() => wfAction("archive")} className="rounded-full border border-error/30 px-3 py-1.5 text-xs font-semibold text-error">Archive</button> : null}
                      {canExecute ? <button disabled={!!busy} onClick={() => wfAction("execute")} className="rounded-full border border-primary/30 px-3 py-1.5 text-xs font-semibold text-primary">Run now</button> : null}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 lg:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant">Name</label>
                      <input className="mt-1 w-full rounded-xl border border-outline-variant/30 bg-white p-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} disabled={!canManage} />
                      <label className="mt-3 block text-xs font-semibold text-on-surface-variant">Description</label>
                      <textarea className="mt-1 w-full rounded-xl border border-outline-variant/30 bg-white p-2 text-sm" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canManage} />
                      <label className="mt-3 block text-xs font-semibold text-on-surface-variant">Steps (JSON, backend-validated)</label>
                      <textarea className="mt-1 w-full rounded-xl border border-outline-variant/30 bg-white p-3 font-mono text-xs" rows={14} value={stepsJson} onChange={(e) => setStepsJson(e.target.value)} disabled={!canManage} />
                      {canManage ? <button disabled={!!busy} onClick={save} className="mt-2 rounded-full border px-4 py-2 text-sm font-semibold">Save draft changes</button> : null}
                      <p className="mt-2 text-xs text-on-surface-variant">Editing creates a new revision and invalidates prior approval.</p>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold">Readable steps</h3>
                      <div className="mt-2 space-y-2">
                        {(selected.steps || []).map((s) => (
                          <div key={`${s.position}-${s.action_type}`} className="rounded-xl border border-outline-variant/10 bg-surface-container-low p-3">
                            <div className="text-sm font-medium">{s.position}. {s.label || s.action_type}</div>
                            <div className="text-xs text-on-surface-variant">Action: {s.action_type}</div>
                            {Object.keys(s.config || {}).length > 0 ? <pre className="mt-2 overflow-auto rounded bg-white p-2 text-[11px] text-on-surface-variant">{JSON.stringify(s.config, null, 2)}</pre> : null}
                            {(s.conditions || []).length > 0 ? <div className="mt-2 text-[11px] text-on-surface-variant">Conditions: {JSON.stringify(s.conditions)}</div> : null}
                          </div>
                        ))}
                        {(selected.steps || []).length === 0 ? <p className="text-sm text-on-surface-variant">No steps.</p> : null}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-5">
              <h2 className="font-display text-lg font-bold">Execution history</h2>
              {!selected ? <p className="mt-2 text-sm text-on-surface-variant">Select a workflow.</p> : executions.length === 0 ? <p className="mt-2 text-sm text-on-surface-variant">No executions yet.</p> : (
                <div className="mt-3 space-y-3">
                  {executions.map((ex) => (
                    <div key={ex.id} className="rounded-xl border border-outline-variant/10 bg-surface-container-low p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-medium">Execution {ex.id.slice(0, 8)} <span className="text-xs uppercase text-on-surface-variant">({ex.status})</span></div>
                        <div className="flex gap-2">
                          {canExecute ? <button className="text-xs text-primary" disabled={!!busy} onClick={() => execAction(ex.id, "pause")}>Pause</button> : null}
                          {canExecute ? <button className="text-xs text-primary" disabled={!!busy} onClick={() => execAction(ex.id, "resume")}>Resume</button> : null}
                          {canExecute ? <button className="text-xs text-error" disabled={!!busy} onClick={() => execAction(ex.id, "cancel")}>Cancel</button> : null}
                        </div>
                      </div>
                      <div className="mt-1 text-xs text-on-surface-variant">Trigger: {ex.trigger_type} ? Rev {ex.workflow_revision} ? Started {fmt(ex.started_at)} ? Completed {fmt(ex.completed_at)}</div>
                      {ex.failure_reason ? <div className="mt-2 rounded bg-error-container/20 px-2 py-1 text-xs text-error">Reason: {ex.failure_reason}</div> : null}
                      <div className="mt-2 space-y-1">
                        {(ex.steps || []).map((s) => (
                          <div key={s.id} className="flex flex-wrap justify-between gap-2 rounded bg-white px-2 py-1 text-xs">
                            <span>{s.position}. {s.label || s.action_type} <span className="text-on-surface-variant">({s.action_type})</span></span>
                            <span className="text-on-surface-variant">{s.status}{s.reason ? ` ? ${s.reason}` : ""}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}

function PlanCard({ plan, canApprove, busy, onApprove, onReject }: { plan: WorkflowPlanProposal; canApprove: boolean; busy: string; onApprove: () => void; onReject: () => void; }) {
  const p: AcquisitionPlan = plan.plan_data;
  const sec = (title: string, items: Array<{ action_type: string; label?: string | null }>) => (
    <div>
      <div className="text-xs font-semibold">{title}</div>
      {items?.length ? <ul className="mt-1 list-disc pl-5 text-xs text-on-surface-variant">{items.map((s, i) => <li key={i}>{s.label || s.action_type} ({s.action_type})</li>)}</ul> : <div className="text-xs text-on-surface-variant">None</div>}
    </div>
  );
  const list = (title: string, items: string[]) => (
    <div>
      <div className="text-xs font-semibold">{title}</div>
      {items?.length ? <ul className="mt-1 list-disc pl-5 text-xs text-on-surface-variant">{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <div className="text-xs text-on-surface-variant">None</div>}
    </div>
  );
  return (
    <div className="mt-4 rounded-xl border border-outline-variant/15 bg-surface-container-low p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold">Proposed plan ({plan.status})</div>
        <div className="flex gap-2">
          {canApprove && plan.status === "proposed" ? <button disabled={!!busy} onClick={onApprove} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white">Approve plan (creates draft workflow)</button> : null}
          {canApprove && plan.status === "proposed" ? <button disabled={!!busy} onClick={onReject} className="rounded-full border px-3 py-1.5 text-xs font-semibold">Reject</button> : null}
        </div>
      </div>
      <p className="mt-2 text-xs text-on-surface-variant"><span className="font-semibold">Objective:</span> {p.objective}</p>
      <p className="mt-1 text-xs text-on-surface-variant"><span className="font-semibold">Target market:</span> {p.target_market}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">{sec("Discovery", p.discovery_steps || [])}{sec("Qualification", p.qualification_steps || [])}{sec("Contact/people", p.contact_steps || [])}{sec("Outreach", p.outreach_steps || [])}</div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">{list("Assumptions", p.assumptions || [])}{list("Missing information", p.missing_information || [])}{list("Approvals required", p.approvals || [])}{list("User facts used", p.user_facts || [])}</div>
      <p className="mt-3 text-[11px] text-on-surface-variant">Approval creates a draft workflow only. Activation and any sending still require explicit workflow approval/activation and delivery safeguards.</p>
      {plan.workflow_id ? <p className="mt-1 text-[11px] text-emerald-700">Draft workflow created: {plan.workflow_id}</p> : null}
    </div>
  );
}
