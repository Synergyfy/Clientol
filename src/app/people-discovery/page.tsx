"use client";

import { useMemo, useState } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import FilterSidebar from "@/components/discovery/FilterSidebar";
import LiveDiscovery from "@/components/discovery/LiveDiscovery";
import ResultsToolbar from "@/components/discovery/ResultsToolbar";
import {
  CompaniesResultsTable,
  PeopleResultsTable,
  SavedListsPanel,
  SavedSearchesPanel,
  SignalsResultsTable,
} from "@/components/discovery/ResultsTables";
import {
  type BuyingSignalRecord,
  type CompanyRecord,
  type DiscoveryContext,
  EMPTY_FILTERS,
  type FilterState,
  INITIAL_LEAD_LISTS,
  INITIAL_SAVED_SEARCHES,
  type LeadList,
  type PersonRecord,
  type ResultViewScope,
  SAMPLE_COMPANIES,
  SAMPLE_PEOPLE,
  SAMPLE_SIGNALS,
  type SavedSearch,
  type SortOption,
  countActiveFilters,
  filterCompanies,
  filterPeople,
  filterSignals,
} from "@/components/discovery/types";

type InspectTarget =
  | { kind: "person"; data: PersonRecord }
  | { kind: "company"; data: CompanyRecord }
  | { kind: "signal"; data: BuyingSignalRecord }
  | null;

export default function ProspectDiscoveryPage() {
  const [mode, setMode] = useState<"live" | "demo">("live");
  const [context, setContext] = useState<DiscoveryContext>("companies");
  const [filters, setFilters] = useState<FilterState>({
    ...EMPTY_FILTERS,
    region: ["Europe"],
    employeeRange: ["51-100"],
  });
  const { api, workspace } = useWorkspace();
  const [filtersVisible, setFiltersVisible] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [scope, setScope] = useState<ResultViewScope>("total");
  const [sortBy, setSortBy] = useState<SortOption>("relevance");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>(["p-1", "c-1"]);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);

  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>(INITIAL_SAVED_SEARCHES);
  const [leadLists, setLeadLists] = useState<LeadList[]>(INITIAL_LEAD_LISTS);

  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState("");
  const [leadListModalOpen, setLeadListModalOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [inspectTarget, setInspectTarget] = useState<InspectTarget>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // Client-side filtered results (clearly labelled sample dataset)
  const filteredPeople = useMemo(
    () => filterPeople(SAMPLE_PEOPLE, filters, excludedIds, savedIds, scope, sortBy),
    [filters, excludedIds, savedIds, scope, sortBy]
  );

  const filteredCompanies = useMemo(
    () => filterCompanies(SAMPLE_COMPANIES, filters, excludedIds, savedIds, scope, sortBy),
    [filters, excludedIds, savedIds, scope, sortBy]
  );

  const filteredSignals = useMemo(
    () => filterSignals(SAMPLE_SIGNALS, filters, excludedIds, savedIds, scope, sortBy),
    [filters, excludedIds, savedIds, scope, sortBy]
  );

  const scopeCounts = useMemo(() => {
    if (context === "people") {
      return {
        total: filterPeople(SAMPLE_PEOPLE, filters, excludedIds, savedIds, "total", sortBy).length,
        netNew: filterPeople(SAMPLE_PEOPLE, filters, excludedIds, savedIds, "net_new", sortBy).length,
        saved: filterPeople(SAMPLE_PEOPLE, filters, excludedIds, savedIds, "saved", sortBy).length,
      };
    }
    if (context === "companies") {
      return {
        total: filterCompanies(SAMPLE_COMPANIES, filters, excludedIds, savedIds, "total", sortBy).length,
        netNew: filterCompanies(SAMPLE_COMPANIES, filters, excludedIds, savedIds, "net_new", sortBy).length,
        saved: filterCompanies(SAMPLE_COMPANIES, filters, excludedIds, savedIds, "saved", sortBy).length,
      };
    }
    return {
      total: filterSignals(SAMPLE_SIGNALS, filters, excludedIds, savedIds, "total", sortBy).length,
      netNew: filterSignals(SAMPLE_SIGNALS, filters, excludedIds, savedIds, "net_new", sortBy).length,
      saved: filterSignals(SAMPLE_SIGNALS, filters, excludedIds, savedIds, "saved", sortBy).length,
    };
  }, [context, filters, excludedIds, savedIds, sortBy]);

  const currentIds =
    context === "people"
      ? filteredPeople.map((p) => p.id)
      : context === "companies"
      ? filteredCompanies.map((c) => c.id)
      : filteredSignals.map((s) => s.id);

  const handleSwitchContext = (next: DiscoveryContext) => {
    setContext(next);
    setSelectedIds([]);
    setPage(1);
  };

  const handleToggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleAll = () => {
    const allSelected =
      currentIds.length > 0 && currentIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : currentIds);
  };

  const handleToggleSave = (id: string) => {
    const alreadySaved = savedIds.includes(id);
    setSavedIds((prev) => {
      const exists = prev.includes(id);
      showToast(exists ? "Removed from saved items" : "Saved to workspace leads");
      return exists ? prev.filter((item) => item !== id) : [...prev, id];
    });
    if (!alreadySaved && workspace) {
      const person = SAMPLE_PEOPLE.find((p) => p.id === id);
      const company = SAMPLE_COMPANIES.find((c) => c.id === id);
      const displayName = person
        ? `${person.company} — ${person.name}`
        : company?.name;
      if (displayName) {
        void api
          .post(`/workspaces/${workspace.id}/leads`, {
            display_name: displayName,
            source: "Prospect Discovery",
            status: "new",
            priority: "medium",
            notes: person
              ? `${person.title} · ${person.location}`
              : `${company?.industry ?? ""} · ${company?.hqLocation ?? ""}`,
          })
          .catch(() => {
            // Keep UI responsive even if role is read-only
          });
      }
    }
  };

  const handleExcludeSelected = () => {
    setExcludedIds((prev) => [...new Set([...prev, ...selectedIds])]);
    showToast(`Excluded ${selectedIds.length} item(s) from current search results`);
    setSelectedIds([]);
  };

  const handleExportCsv = () => {
    const rows =
      context === "people"
        ? filteredPeople
            .filter((p) => selectedIds.includes(p.id))
            .map((p) => `${p.name},${p.title},${p.company},${p.location},${p.emailStatus}`)
        : filteredCompanies
            .filter((c) => selectedIds.includes(c.id))
            .map((c) => `${c.name},${c.domain},${c.industry},${c.hqLocation},${c.employeeCount}`);

    const csv = rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clientol-${context}-sample-export.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${selectedIds.length} sample row(s) to CSV`);
  };

  const handleCreateSavedSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveSearchName.trim()) return;
    const searchCtx =
      context === "companies" || context === "signals" ? context : "people";
    const newSearch: SavedSearch = {
      id: `ss-${Date.now()}`,
      name: saveSearchName.trim(),
      context: searchCtx,
      filters: { ...filters },
      createdAt: "Just now",
    };
    setSavedSearches((prev) => [newSearch, ...prev]);
    setSaveSearchName("");
    setSaveSearchOpen(false);
    showToast("Saved search locally (prototype state)");
  };

  const handleAddToList = (listId: string) => {
    setLeadLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              itemIds: [...new Set([...l.itemIds, ...selectedIds])],
              updatedAt: "Just now",
            }
          : l
      )
    );
    setLeadListModalOpen(false);
    setSelectedIds([]);
    showToast("Added selected prospects to list (prototype state)");
  };

  const handleCreateNewList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const created: LeadList = {
      id: `list-${Date.now()}`,
      name: newListName.trim(),
      description: "Created from Prospect Discovery",
      itemIds: [...selectedIds],
      updatedAt: "Just now",
    };
    setLeadLists((prev) => [created, ...prev]);
    setNewListName("");
    setLeadListModalOpen(false);
    setSelectedIds([]);
    showToast(`Created "${created.name}" (prototype state)`);
  };

  const isSearchableContext =
    context === "people" || context === "companies" || context === "signals";
  const activeFilterCount = countActiveFilters(filters, context);

  if (mode === "live") {
    return (
      <DashboardShell
        title="Prospect Discovery"
        subtitle="Approved-source company discovery"
      >
        <LiveDiscovery onViewDemo={() => setMode("demo")} />
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Prospect Discovery"
      subtitle="Unified Companies, People & Buying Signals"
    >
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 px-4 py-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface text-xs font-semibold shadow-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-primary-fixed-dim text-[16px]">
            info
          </span>
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {/* Top Search Header: Title, Prototype Label, Context Search Input, Navigation Tabs */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
                Search
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-semibold text-on-surface-variant border border-outline-variant/25">
                Sample Dataset · Client-Side Filtering
              </span>
              <button
                type="button"
                onClick={() => setMode("live")}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-primary/30 bg-primary-fixed/30 px-2.5 text-[10px] font-semibold text-primary"
              >
                <span className="material-symbols-outlined text-[14px]">
                  travel_explore
                </span>
                Live approved sources
              </button>
            </div>

            {/* Prominent Context-Sensitive Search Input */}
            {isSearchableContext && (
              <div className="flex items-center gap-2 w-full sm:w-80">
                <div className="relative flex-1">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[17px] pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={filters.searchText}
                    onChange={(e) =>
                      setFilters({ ...filters, searchText: e.target.value })
                    }
                    placeholder={
                      context === "companies"
                        ? "Search companies, domains, tech..."
                        : context === "signals"
                        ? "Search companies, signal events..."
                        : "Search people, job titles, skills..."
                    }
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs text-on-surface placeholder:text-outline focus:border-primary outline-hidden shadow-2xs"
                  />
                </div>

                {/* Mobile Filter Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="lg:hidden h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 shrink-0"
                >
                  <span className="material-symbols-outlined text-[16px]">tune</span>
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Top Search Navigation Tabs */}
          <div className="flex items-center gap-1 sm:gap-4 border-b border-outline-variant/20 overflow-x-auto">
            {(
              [
                { id: "people", label: "People", icon: "group" },
                { id: "companies", label: "Companies", icon: "domain" },
                { id: "signals", label: "Buying Signals", icon: "bolt" },
                { id: "saved_lists", label: "Saved Lists", icon: "list_alt" },
                { id: "saved_searches", label: "Saved Searches", icon: "bookmark" },
              ] as const
            ).map((tab) => {
              const active = context === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchContext(tab.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Workspace Split: Left Filter Sidebar + Main Results Panel */}
        <div className="flex flex-col lg:flex-row gap-4 items-start">
          {/* Desktop Persistent Filter Sidebar */}
          {isSearchableContext && filtersVisible && (
            <div className="hidden lg:block">
              <FilterSidebar
                context={context}
                filters={filters}
                onChangeFilters={setFilters}
                onClearAll={() => setFilters(EMPTY_FILTERS)}
                onOpenSaveSearch={() => setSaveSearchOpen(true)}
                savedSearches={savedSearches}
                onApplySavedSearch={(ss) => {
                  setContext(ss.context);
                  setFilters(ss.filters);
                  showToast(`Applied "${ss.name}"`);
                }}
                onDeleteSavedSearch={(id) =>
                  setSavedSearches((prev) => prev.filter((s) => s.id !== id))
                }
                showMoreFilters={showMoreFilters}
                onToggleMoreFilters={() => setShowMoreFilters((p) => !p)}
              />
            </div>
          )}

          {/* Main Results Panel */}
          <div className="flex-1 min-w-0 w-full bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs overflow-hidden">
            {isSearchableContext ? (
              <>
                <ResultsToolbar
                  context={context}
                  filters={filters}
                  onChangeFilters={setFilters}
                  onClearAll={() => setFilters(EMPTY_FILTERS)}
                  filtersVisible={filtersVisible}
                  onToggleFilters={() => setFiltersVisible((p) => !p)}
                  scope={scope}
                  onChangeScope={setScope}
                  counts={scopeCounts}
                  sortBy={sortBy}
                  onChangeSort={setSortBy}
                  selectedCount={selectedIds.length}
                  onClearSelection={() => setSelectedIds([])}
                  onOpenLeadListModal={() => setLeadListModalOpen(true)}
                  onExcludeSelected={handleExcludeSelected}
                  onExportCsv={handleExportCsv}
                  onUnavailableAction={(msg) => showToast(msg)}
                />

                {/* Results Table or Empty State */}
                {currentIds.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <span className="material-symbols-outlined text-3xl text-outline">
                      search_off
                    </span>
                    <p className="text-sm font-bold text-on-surface">
                      No matching {context} in sample dataset
                    </p>
                    <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                      Try clearing one or more active filters, or reset exclusions to view all sample records.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilters(EMPTY_FILTERS);
                        setExcludedIds([]);
                        setScope("total");
                      }}
                      className="mt-2 h-8 px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <>
                    {context === "people" && (
                      <PeopleResultsTable
                        rows={filteredPeople}
                        selectedIds={selectedIds}
                        savedIds={savedIds}
                        onToggleOne={handleToggleOne}
                        onToggleAll={handleToggleAll}
                        onToggleSave={handleToggleSave}
                        onInspectPerson={(p) => setInspectTarget({ kind: "person", data: p })}
                      />
                    )}
                    {context === "companies" && (
                      <CompaniesResultsTable
                        rows={filteredCompanies}
                        selectedIds={selectedIds}
                        savedIds={savedIds}
                        onToggleOne={handleToggleOne}
                        onToggleAll={handleToggleAll}
                        onToggleSave={handleToggleSave}
                        onInspectCompany={(c) => setInspectTarget({ kind: "company", data: c })}
                      />
                    )}
                    {context === "signals" && (
                      <SignalsResultsTable
                        rows={filteredSignals}
                        selectedIds={selectedIds}
                        onToggleOne={handleToggleOne}
                        onToggleAll={handleToggleAll}
                        onInspectSignal={(s) => setInspectTarget({ kind: "signal", data: s })}
                      />
                    )}

                    {/* Pagination Footer */}
                    <div className="px-4 py-3 border-t border-outline-variant/20 flex items-center justify-between text-xs text-on-surface-variant">
                      <span>
                        1 - {currentIds.length} of {currentIds.length} sample results
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={page === 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="w-7 h-7 rounded border border-outline-variant/30 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                        </button>
                        <span className="px-2 font-semibold text-on-surface">{page}</span>
                        <button
                          type="button"
                          disabled
                          className="w-7 h-7 rounded border border-outline-variant/30 flex items-center justify-center opacity-40 cursor-not-allowed"
                        >
                          <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : context === "saved_lists" ? (
              <SavedListsPanel
                lists={leadLists}
                onCreateList={() => setLeadListModalOpen(true)}
              />
            ) : (
              <SavedSearchesPanel
                savedSearches={savedSearches}
                onApply={(ss) => {
                  setContext(ss.context);
                  setFilters(ss.filters);
                  showToast(`Reopened "${ss.name}"`);
                }}
                onDelete={(id) =>
                  setSavedSearches((prev) => prev.filter((s) => s.id !== id))
                }
              />
            )}
          </div>
        </div>
      </div>

      {/* Mobile Full-Screen Filter Sheet */}
      {mobileFilterOpen && isSearchableContext && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col bg-surface-container-lowest">
          <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/20">
            <span className="text-sm font-bold text-on-surface">Discovery Filters</span>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="text-xs font-bold text-primary"
            >
              Done
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <FilterSidebar
              context={context}
              filters={filters}
              onChangeFilters={setFilters}
              onClearAll={() => setFilters(EMPTY_FILTERS)}
              onOpenSaveSearch={() => {
                setMobileFilterOpen(false);
                setSaveSearchOpen(true);
              }}
              savedSearches={savedSearches}
              onApplySavedSearch={(ss) => {
                setContext(ss.context);
                setFilters(ss.filters);
                setMobileFilterOpen(false);
              }}
              onDeleteSavedSearch={(id) =>
                setSavedSearches((prev) => prev.filter((s) => s.id !== id))
              }
              showMoreFilters={showMoreFilters}
              onToggleMoreFilters={() => setShowMoreFilters((p) => !p)}
            />
          </div>
        </div>
      )}

      {/* Save Search Modal */}
      {saveSearchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-xs">
          <form
            onSubmit={handleCreateSavedSearch}
            className="w-full max-w-sm bg-surface-container-lowest rounded-xl border border-outline-variant/25 p-5 shadow-xl space-y-4"
          >
            <h3 className="text-sm font-bold text-on-surface">Save Current Search</h3>
            <input
              type="text"
              required
              value={saveSearchName}
              onChange={(e) => setSaveSearchName(e.target.value)}
              placeholder="e.g. UK SaaS Decision Makers"
              className="w-full h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface outline-hidden focus:border-primary"
            />
            <p className="text-[11px] text-on-surface-variant">
              Saved searches are stored in local prototype state until backend persistence is connected.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveSearchOpen(false)}
                className="h-8 px-3 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-primary text-on-primary text-xs font-bold"
              >
                Save Search
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Save to Lead List Modal */}
      {leadListModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant/25 p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-on-surface">Save to Lead List</h3>
              <button
                type="button"
                onClick={() => setLeadListModalOpen(false)}
                className="text-outline hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {leadLists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => handleAddToList(list.id)}
                  className="w-full p-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-left flex items-center justify-between cursor-pointer"
                >
                  <span className="text-xs font-semibold text-on-surface">{list.name}</span>
                  <span className="text-[11px] text-outline">{list.itemIds.length} items</span>
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateNewList} className="pt-3 border-t border-outline-variant/20 space-y-2">
              <label className="text-xs font-semibold text-on-surface block">
                Or create a new list
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="New list name..."
                  className="flex-1 h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden focus:border-primary"
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg bg-primary text-on-primary text-xs font-bold shrink-0"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Responsive Detail Dossier Drawer (Right-side on Desktop, Bottom Sheet on Mobile) */}
      {inspectTarget && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:flex-row md:justify-end bg-on-surface/40 backdrop-blur-xs">
          <div className="absolute inset-0" onClick={() => setInspectTarget(null)} />
          <div className="relative z-10 w-full md:max-w-md bg-surface-container-lowest rounded-t-2xl md:rounded-none md:h-full shadow-2xl flex flex-col max-h-[85vh] md:max-h-full overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-outline-variant/20">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                {inspectTarget.kind === "person"
                  ? "Contact Intelligence & Provenance"
                  : inspectTarget.kind === "company"
                  ? "Company Profile & Provenance"
                  : "Buying Signal Evidence"}
              </span>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="w-7 h-7 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {inspectTarget.kind === "person" && (
                <>
                  <div>
                    <h3 className="text-base font-bold text-on-surface">
                      {inspectTarget.data.name}
                    </h3>
                    <p className="text-on-surface-variant">
                      {inspectTarget.data.title} · {inspectTarget.data.company}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1.5">
                    <p className="font-bold text-on-surface">Contact &amp; Eligibility</p>
                    <p>Email: {inspectTarget.data.emailStatus === "Unavailable" ? "Not available" : inspectTarget.data.email}</p>
                    <p>Verification Status: <strong>{inspectTarget.data.emailStatus}</strong></p>
                    <p>
                      Outreach Eligibility:{" "}
                      <strong className={inspectTarget.data.outreachEligible ? "text-emerald-700" : "text-amber-700"}>
                        {inspectTarget.data.outreachEligible
                          ? "Permitted for authorised outreach"
                          : "Requires eligibility / compliance review"}
                      </strong>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1">
                    <p className="font-bold text-on-surface">Data Provenance</p>
                    <p>Source: {inspectTarget.data.source}</p>
                    <p>Retrieved: {inspectTarget.data.retrievedAt}</p>
                  </div>
                </>
              )}

              {inspectTarget.kind === "company" && (
                <>
                  <div>
                    <h3 className="text-base font-bold text-on-surface">
                      {inspectTarget.data.name}
                    </h3>
                    <p className="text-on-surface-variant">
                      {inspectTarget.data.domain} · {inspectTarget.data.industry}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1.5">
                    <p>HQ: {inspectTarget.data.hqLocation}</p>
                    <p>Employees: {inspectTarget.data.employeeCount} ({inspectTarget.data.employeeRange})</p>
                    <p>Revenue Range: {inspectTarget.data.revenueRange}</p>
                    <p>Funding: {inspectTarget.data.funding}</p>
                    <p>Technologies: {inspectTarget.data.technologies.join(", ")}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1">
                    <p className="font-bold text-on-surface">Data Provenance</p>
                    <p>Source: {inspectTarget.data.source}</p>
                    <p>Verification: {inspectTarget.data.verifiedStatus} · {inspectTarget.data.retrievedAt}</p>
                  </div>
                </>
              )}

              {inspectTarget.kind === "signal" && (
                <>
                  <div>
                    <span className="px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed-variant text-[10px] font-bold">
                      {inspectTarget.data.signalType}
                    </span>
                    <h3 className="text-base font-bold text-on-surface mt-2">
                      {inspectTarget.data.company}
                    </h3>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1.5">
                    <p className="font-bold text-on-surface">Observed Evidence</p>
                    <p className="leading-relaxed">{inspectTarget.data.description}</p>
                    <p className="text-on-surface-variant">
                      Relevance: {inspectTarget.data.relevance}
                    </p>
                    <p className="text-[11px] text-outline pt-1">
                      Note: Signals indicate a possible business need, not guaranteed purchase intent.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low space-y-1">
                    <p>Original Source: {inspectTarget.data.originalSource}</p>
                    <p>Observed: {inspectTarget.data.dateObserved}</p>
                    <p>Confidence: {inspectTarget.data.confidence}</p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
