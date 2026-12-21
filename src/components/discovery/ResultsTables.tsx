"use client";

import {
  type BuyingSignalRecord,
  type CompanyRecord,
  type LeadList,
  type PersonRecord,
  type SavedSearch,
} from "./types";

interface PeopleTableProps {
  rows: PersonRecord[];
  selectedIds: string[];
  savedIds: string[];
  onToggleOne: (id: string) => void;
  onToggleAll: () => void;
  onToggleSave: (id: string) => void;
  onInspectPerson: (person: PersonRecord) => void;
}

export function PeopleResultsTable({
  rows,
  selectedIds,
  savedIds,
  onToggleOne,
  onToggleAll,
  onToggleSave,
  onInspectPerson,
}: PeopleTableProps) {
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  return (
    <>
      {/* Desktop/Tablet Horizontal-Scroll Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-outline-variant/20 bg-surface-container-low/60 text-[10px] font-bold uppercase tracking-wider text-outline">
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  aria-label="Select all people"
                  className="rounded accent-primary cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-3">Contact</th>
              <th className="py-2.5 px-3">Job Title</th>
              <th className="py-2.5 px-3">Company</th>
              <th className="py-2.5 px-3">Location</th>
              <th className="py-2.5 px-3">Business Contact &amp; Eligibility</th>
              <th className="py-2.5 px-3 text-right">Score</th>
              <th className="py-2.5 px-3">Provenance</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/15">
            {rows.map((p) => {
              const isSelected = selectedIds.includes(p.id);
              const isSaved = savedIds.includes(p.id);
              return (
                <tr
                  key={p.id}
                  onClick={() => onInspectPerson(p)}
                  className={`hover:bg-surface-container-low/60 transition-colors cursor-pointer ${
                    isSelected ? "bg-primary-fixed/20" : ""
                  }`}
                >
                  <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleOne(p.id)}
                      aria-label={`Select ${p.name}`}
                      className="rounded accent-primary cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-[11px] shrink-0">
                        {p.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface truncate">{p.name}</p>
                        <p className="text-[10px] text-outline">{p.seniority} · {p.department}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-on-surface max-w-[180px] truncate">
                    {p.title}
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-on-surface">{p.company}</p>
                    <p className="text-[10px] text-outline">{p.industry} · {p.employeeRange}</p>
                  </td>
                  <td className="py-3 px-3 text-on-surface-variant whitespace-nowrap">
                    {p.location}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] font-medium text-on-surface">
                        {p.emailStatus === "Unavailable" ? "Not available" : p.email}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span
                          className={`font-semibold ${
                            p.emailStatus === "Verified"
                              ? "text-emerald-700"
                              : p.emailStatus === "Available"
                              ? "text-primary"
                              : "text-outline"
                          }`}
                        >
                          {p.emailStatus}
                        </span>
                        <span className="text-outline">·</span>
                        <span
                          className={
                            p.outreachEligible ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"
                          }
                        >
                          {p.outreachEligible ? "Eligible" : "Review Eligibility"}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-on-surface">
                    {p.prospectScore}
                  </td>
                  <td className="py-3 px-3">
                    <p className="text-[11px] text-on-surface-variant max-w-[150px] truncate" title={p.source}>
                      {p.source}
                    </p>
                    <p className="text-[10px] text-outline">{p.retrievedAt}</p>
                  </td>
                  <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleSave(p.id)}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSaved
                          ? "bg-primary-fixed text-on-primary-fixed-variant border-primary/20"
                          : "bg-surface-container-lowest text-on-surface border-outline-variant/40 hover:bg-surface-container-low"
                      }`}
                    >
                      {isSaved ? "Saved" : "+ Save"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-outline-variant/15">
        {rows.map((p) => {
          const isSaved = savedIds.includes(p.id);
          return (
            <div
              key={p.id}
              onClick={() => onInspectPerson(p)}
              className="p-3 space-y-2 active:bg-surface-container-low cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(p.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleOne(p.id)}
                    className="rounded accent-primary"
                  />
                  <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-xs shrink-0">
                    {p.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-on-surface truncate">{p.name}</p>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {p.title} · {p.company}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSave(p.id);
                  }}
                  className={`px-2 py-1 rounded text-[10px] font-bold border shrink-0 ${
                    isSaved
                      ? "bg-primary-fixed text-on-primary-fixed-variant border-primary/20"
                      : "bg-surface-container-low text-on-surface border-outline-variant/30"
                  }`}
                >
                  {isSaved ? "Saved" : "+ Save"}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant pl-6">
                <span>{p.location} · Score {p.prospectScore}</span>
                <span className={p.outreachEligible ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                  {p.emailStatus} · {p.outreachEligible ? "Eligible" : "Not Eligible"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

interface CompaniesTableProps {
  rows: CompanyRecord[];
  selectedIds: string[];
  savedIds: string[];
  onToggleOne: (id: string) => void;
  onToggleAll: () => void;
  onToggleSave: (id: string) => void;
  onInspectCompany: (company: CompanyRecord) => void;
}

export function CompaniesResultsTable({
  rows,
  selectedIds,
  savedIds,
  onToggleOne,
  onToggleAll,
  onToggleSave,
  onInspectCompany,
}: CompaniesTableProps) {
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-outline-variant/20 bg-surface-container-low/60 text-[10px] font-bold uppercase tracking-wider text-outline">
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  aria-label="Select all companies"
                  className="rounded accent-primary cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-3">Company</th>
              <th className="py-2.5 px-3">Industry</th>
              <th className="py-2.5 px-3">Location</th>
              <th className="py-2.5 px-3"># Employees</th>
              <th className="py-2.5 px-3 text-right">Company Score</th>
              <th className="py-2.5 px-3">Buying Signals</th>
              <th className="py-2.5 px-3">Provenance</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/15">
            {rows.map((c) => {
              const isSelected = selectedIds.includes(c.id);
              const isSaved = savedIds.includes(c.id);
              return (
                <tr
                  key={c.id}
                  onClick={() => onInspectCompany(c)}
                  className={`hover:bg-surface-container-low/60 transition-colors cursor-pointer ${
                    isSelected ? "bg-primary-fixed/20" : ""
                  }`}
                >
                  <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleOne(c.id)}
                      aria-label={`Select ${c.name}`}
                      className="rounded accent-primary cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-primary hover:underline">{c.name}</p>
                    <p className="text-[10px] text-outline">
                      {c.domain} · {c.companyType}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-on-surface">{c.industry}</td>
                  <td className="py-3 px-3 text-on-surface-variant whitespace-nowrap">
                    {c.hqLocation}
                  </td>
                  <td className="py-3 px-3 text-on-surface font-medium">
                    {c.employeeCount} <span className="text-[10px] text-outline">({c.employeeRange})</span>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-on-surface">
                    {c.companyScore}
                  </td>
                  <td className="py-3 px-3">
                    {c.buyingSignalSummary ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary-fixed/50 text-on-secondary-fixed-variant text-[10px] font-semibold">
                        <span className="material-symbols-outlined text-[12px]">bolt</span>
                        {c.buyingSignalSummary}
                      </span>
                    ) : (
                      <span className="text-[11px] text-outline">None observed</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <p className="text-[11px] text-on-surface-variant">{c.source}</p>
                    <p className="text-[10px] text-outline">
                      {c.verifiedStatus} · {c.retrievedAt}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onToggleSave(c.id)}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isSaved
                          ? "bg-primary-fixed text-on-primary-fixed-variant border-primary/20"
                          : "bg-surface-container-lowest text-on-surface border-outline-variant/40 hover:bg-surface-container-low"
                      }`}
                    >
                      {isSaved ? "Saved" : "+ Save"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-outline-variant/15">
        {rows.map((c) => {
          const isSaved = savedIds.includes(c.id);
          return (
            <div
              key={c.id}
              onClick={() => onInspectCompany(c)}
              className="p-3 space-y-1.5 active:bg-surface-container-low cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(c.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleOne(c.id)}
                    className="rounded accent-primary"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-primary truncate">{c.name}</p>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {c.industry} · {c.hqLocation}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSave(c.id);
                  }}
                  className={`px-2 py-1 rounded text-[10px] font-bold border shrink-0 ${
                    isSaved
                      ? "bg-primary-fixed text-on-primary-fixed-variant border-primary/20"
                      : "bg-surface-container-low text-on-surface border-outline-variant/30"
                  }`}
                >
                  {isSaved ? "Saved" : "+ Save"}
                </button>
              </div>
              <div className="flex items-center justify-between text-[10px] text-outline pl-6">
                <span>{c.employeeCount} employees · Score {c.companyScore}</span>
                <span>{c.source}</span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

interface SignalsTableProps {
  rows: BuyingSignalRecord[];
  selectedIds: string[];
  onToggleOne: (id: string) => void;
  onToggleAll: () => void;
  onInspectSignal: (signal: BuyingSignalRecord) => void;
}

export function SignalsResultsTable({
  rows,
  selectedIds,
  onToggleOne,
  onToggleAll,
  onInspectSignal,
}: SignalsTableProps) {
  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.includes(r.id));

  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-outline-variant/20 bg-surface-container-low/60 text-[10px] font-bold uppercase tracking-wider text-outline">
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  aria-label="Select all signals"
                  className="rounded accent-primary cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-3">Company</th>
              <th className="py-2.5 px-3">Signal Type</th>
              <th className="py-2.5 px-3">Observed Event (Evidence)</th>
              <th className="py-2.5 px-3">Original Source</th>
              <th className="py-2.5 px-3">Date Observed</th>
              <th className="py-2.5 px-3">Confidence</th>
              <th className="py-2.5 px-3 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/15">
            {rows.map((s) => (
              <tr
                key={s.id}
                onClick={() => onInspectSignal(s)}
                className="hover:bg-surface-container-low/60 transition-colors cursor-pointer"
              >
                <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(s.id)}
                    onChange={() => onToggleOne(s.id)}
                    aria-label={`Select ${s.company}`}
                    className="rounded accent-primary cursor-pointer"
                  />
                </td>
                <td className="py-3 px-3">
                  <p className="font-semibold text-on-surface">{s.company}</p>
                  <p className="text-[10px] text-outline">{s.industry}</p>
                </td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-md bg-secondary-fixed/50 text-on-secondary-fixed-variant text-[10px] font-bold whitespace-nowrap">
                    {s.signalType}
                  </span>
                </td>
                <td className="py-3 px-3 max-w-[260px]">
                  <p className="text-on-surface leading-snug">{s.description}</p>
                  <p className="text-[10px] text-on-surface-variant mt-0.5">
                    Relevance: {s.relevance}
                  </p>
                </td>
                <td className="py-3 px-3 text-on-surface-variant">{s.originalSource}</td>
                <td className="py-3 px-3 text-on-surface-variant whitespace-nowrap">
                  {s.dateObserved}
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      s.confidence === "High"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-surface-container text-on-surface-variant"
                    }`}
                  >
                    {s.confidence}
                  </span>
                </td>
                <td className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectSignal(s);
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    View Details
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-outline-variant/15">
        {rows.map((s) => (
          <div
            key={s.id}
            onClick={() => onInspectSignal(s)}
            className="p-3 space-y-1.5 active:bg-surface-container-low cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-on-surface">{s.company}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-secondary-fixed/50 text-on-secondary-fixed-variant">
                {s.signalType}
              </span>
            </div>
            <p className="text-[11px] text-on-surface leading-snug">{s.description}</p>
            <div className="flex items-center justify-between text-[10px] text-outline">
              <span>{s.originalSource}</span>
              <span>{s.dateObserved} · {s.confidence}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function SavedListsPanel({
  lists,
  onCreateList,
}: {
  lists: LeadList[];
  onCreateList: () => void;
}) {
  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Saved Lead Lists</h2>
          <p className="text-xs text-on-surface-variant">
            Local prototype state — list persistence will connect to Lead Management backend.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateList}
          className="h-8 px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          <span>New List</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {lists.map((list) => (
          <div
            key={list.id}
            className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-xs font-bold text-on-surface">{list.name}</h3>
              <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest text-[10px] font-bold text-primary">
                {list.itemIds.length} items
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">{list.description}</p>
            <p className="text-[10px] text-outline">Updated {list.updatedAt}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SavedSearchesPanel({
  savedSearches,
  onApply,
  onDelete,
}: {
  savedSearches: SavedSearch[];
  onApply: (ss: SavedSearch) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-on-surface">Saved Searches</h2>
        <p className="text-xs text-on-surface-variant">
          Local prototype state — reopen any saved criteria to restore its context and filters.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {savedSearches.map((ss) => (
          <div
            key={ss.id}
            className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/25 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant">
                  {ss.context}
                </span>
                <span className="text-[10px] text-outline">{ss.createdAt}</span>
              </div>
              <h3 className="text-xs font-bold text-on-surface mt-2">{ss.name}</h3>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-outline-variant/15">
              <button
                type="button"
                onClick={() => onApply(ss)}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                Open Search →
              </button>
              <button
                type="button"
                onClick={() => onDelete(ss.id)}
                className="text-xs font-medium text-outline hover:text-error cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
