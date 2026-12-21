"use client";

import {
  type DiscoveryContext,
  type FilterState,
  type ResultViewScope,
  type SortOption,
} from "./types";

interface ResultsToolbarProps {
  context: DiscoveryContext;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onClearAll: () => void;
  filtersVisible: boolean;
  onToggleFilters: () => void;
  scope: ResultViewScope;
  onChangeScope: (scope: ResultViewScope) => void;
  counts: { total: number; netNew: number; saved: number };
  sortBy: SortOption;
  onChangeSort: (sort: SortOption) => void;
  selectedCount: number;
  onClearSelection: () => void;
  onOpenLeadListModal: () => void;
  onExcludeSelected: () => void;
  onExportCsv: () => void;
  onUnavailableAction: (label: string) => void;
}

export default function ResultsToolbar({
  context,
  filters,
  onChangeFilters,
  onClearAll,
  filtersVisible,
  onToggleFilters,
  scope,
  onChangeScope,
  counts,
  sortBy,
  onChangeSort,
  selectedCount,
  onClearSelection,
  onOpenLeadListModal,
  onExcludeSelected,
  onExportCsv,
  onUnavailableAction,
}: ResultsToolbarProps) {
  // Build removable active filter chips
  const chips: { label: string; onRemove: () => void }[] = [];

  const addChips = (key: keyof FilterState, prefix: string) => {
    const arr = filters[key];
    if (!Array.isArray(arr)) return;
    arr.forEach((val) => {
      chips.push({
        label: `${prefix}: ${val}`,
        onRemove: () =>
          onChangeFilters({
            ...filters,
            [key]: arr.filter((v) => v !== val),
          }),
      });
    });
  };

  addChips("region", "Location");
  if (context === "people") {
    addChips("seniority", "Seniority");
    addChips("department", "Department");
    addChips("emailStatus", "Email");
    addChips("industry", "Industry");
    addChips("employeeRange", "Size");
    addChips("source", "Source");
  } else if (context === "companies") {
    addChips("employeeRange", "Employees");
    addChips("industry", "Industry");
    addChips("technology", "Tech");
    addChips("companyType", "Type");
    if (filters.hasBuyingSignalOnly) {
      chips.push({
        label: "Has Buying Signals",
        onRemove: () => onChangeFilters({ ...filters, hasBuyingSignalOnly: false }),
      });
    }
  } else if (context === "signals") {
    addChips("signalType", "Signal");
    addChips("observationWindow", "Window");
    addChips("confidence", "Confidence");
  }

  return (
    <div className="bg-surface-container-lowest rounded-t-xl border-b border-outline-variant/20 p-3 sm:px-4 space-y-2.5">
      {/* Row 1: Hide Filters | Total / Net New / Saved | Sort */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={onToggleFilters}
            className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">tune</span>
            <span>{filtersVisible ? "Hide Filters" : "Show Filters"}</span>
          </button>

          <div className="flex items-center gap-1 sm:gap-2 text-xs">
            {(
              [
                { id: "total", label: `Total (${counts.total})` },
                { id: "net_new", label: `Net New (${counts.netNew})` },
                { id: "saved", label: `Saved (${counts.saved})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeScope(tab.id)}
                className={`px-2.5 py-1.5 font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  scope === tab.id
                    ? "border-primary text-primary"
                    : "border-transparent text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sort Control */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-outline hidden sm:inline">Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as SortOption)}
            aria-label="Sort results"
            className="h-8 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-semibold text-on-surface outline-hidden cursor-pointer"
          >
            <option value="relevance">Relevance</option>
            <option value="score_desc">Score: High to Low</option>
            <option value="name_asc">Name: A to Z</option>
            <option value="recent">Most Recent</option>
          </select>
        </div>
      </div>

      {/* Row 2: Active Filter Chips */}
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-outline mr-1">
            Active:
          </span>
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container text-[11px] font-medium text-on-surface hover:bg-error-container hover:text-on-error-container transition-colors cursor-pointer"
            >
              <span>{chip.label}</span>
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          ))}
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] font-semibold text-primary hover:underline ml-1 cursor-pointer"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Row 3: Contextual Bulk Action Toolbar */}
      {selectedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-primary-fixed/40 border border-primary/20">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold text-primary">{selectedCount} selected</span>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[11px] font-medium text-on-surface-variant hover:text-on-surface underline cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenLeadListModal}
              className="h-7 px-2.5 rounded-md bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-primary-container transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">playlist_add</span>
              <span>Save to Lead List</span>
            </button>

            <button
              type="button"
              onClick={onExcludeSelected}
              className="h-7 px-2.5 rounded-md bg-surface-container-lowest border border-outline-variant/30 text-on-surface text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-container-low transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">block</span>
              <span>Exclude</span>
            </button>

            <button
              type="button"
              onClick={onExportCsv}
              className="h-7 px-2.5 rounded-md bg-surface-container-lowest border border-outline-variant/30 text-on-surface text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-container-low transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">download</span>
              <span>Export CSV</span>
            </button>

            {/* Backend-gated actions clearly marked */}
            <button
              type="button"
              onClick={() =>
                onUnavailableAction(
                  "Bulk Enrichment requires Contact Intelligence backend integration."
                )
              }
              title="Backend integration required"
              className="h-7 px-2.5 rounded-md bg-surface-container text-outline border border-outline-variant/25 text-[11px] font-medium inline-flex items-center gap-1 cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[14px]">auto_fix_high</span>
              <span>Enrich (Soon)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUnavailableAction(
                  "Add to Outreach requires the Outreach module & per-contact eligibility checks."
                )
              }
              title="Outreach module required"
              className="h-7 px-2.5 rounded-md bg-surface-container text-outline border border-outline-variant/25 text-[11px] font-medium inline-flex items-center gap-1 cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[14px]">send</span>
              <span>Add to Outreach (Soon)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
