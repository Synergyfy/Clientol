"use client";

import { useState } from "react";
import {
  type DiscoveryContext,
  type FilterState,
  type SavedSearch,
  countActiveFilters,
} from "./types";

interface FilterSidebarProps {
  context: DiscoveryContext;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onClearAll: () => void;
  onOpenSaveSearch: () => void;
  savedSearches: SavedSearch[];
  onApplySavedSearch: (ss: SavedSearch) => void;
  onDeleteSavedSearch: (id: string) => void;
  showMoreFilters: boolean;
  onToggleMoreFilters: () => void;
}

interface FilterCategoryProps {
  title: string;
  icon: string;
  selectedValues: string[];
  options: string[];
  onToggleValue: (val: string) => void;
  onClearCategory: () => void;
  defaultOpen?: boolean;
}

function FilterCategory({
  title,
  icon,
  selectedValues,
  options,
  onToggleValue,
  onClearCategory,
  defaultOpen = false,
}: FilterCategoryProps) {
  const [open, setOpen] = useState(defaultOpen || selectedValues.length > 0);

  return (
    <div className="border-b border-outline-variant/20 last:border-b-0">
      <div className="flex items-center justify-between px-3.5 py-2.5 hover:bg-surface-container-low/60 transition-colors">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 flex-1 text-left min-w-0 cursor-pointer"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              selectedValues.length > 0 ? "bg-primary" : "bg-transparent"
            }`}
          />
          <span className="material-symbols-outlined text-[16px] text-outline shrink-0">
            {icon}
          </span>
          <span className="text-xs font-semibold text-on-surface truncate">
            {title}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedValues.length > 0 && (
            <button
              type="button"
              onClick={onClearCategory}
              title={`Clear ${title}`}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-bold text-on-surface hover:bg-error-container hover:text-on-error-container transition-colors cursor-pointer"
            >
              <span>×</span>
              <span>{selectedValues.length}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="text-outline hover:text-on-surface cursor-pointer"
            aria-label={`Toggle ${title}`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {open ? "expand_less" : "expand_more"}
            </span>
          </button>
        </div>
      </div>

      {open && (
        <div className="px-3.5 pb-3 pt-0.5 space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {options.map((opt) => {
              const active = selectedValues.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onToggleValue(opt)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary border-primary shadow-2xs"
                      : "bg-surface-container-low text-on-surface-variant border-outline-variant/25 hover:border-outline-variant hover:text-on-surface"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function FilterSidebar({
  context,
  filters,
  onChangeFilters,
  onClearAll,
  onOpenSaveSearch,
  savedSearches,
  onApplySavedSearch,
  onDeleteSavedSearch,
  showMoreFilters,
  onToggleMoreFilters,
}: FilterSidebarProps) {
  const [panelTab, setPanelTab] = useState<"search" | "saved">("search");

  const activeCount = countActiveFilters(filters, context);

  const toggleArrayValue = (key: keyof FilterState, value: string) => {
    const current = filters[key];
    if (!Array.isArray(current)) return;
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    onChangeFilters({ ...filters, [key]: next });
  };

  const clearArrayKey = (key: keyof FilterState) => {
    onChangeFilters({ ...filters, [key]: [] });
  };

  const searchPlaceholder =
    context === "companies"
      ? "Search Companies..."
      : context === "signals"
      ? "Search Buying Signals..."
      : "Search People, titles, skills...";

  return (
    <aside className="w-full lg:w-[296px] shrink-0 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs flex flex-col lg:max-h-[calc(100vh-180px)] overflow-hidden">
      {/* Sub-tabs: Search | Saved searches */}
      <div className="flex items-center gap-4 px-3.5 pt-3 border-b border-outline-variant/20 text-xs shrink-0">
        <button
          type="button"
          onClick={() => setPanelTab("search")}
          className={`pb-2.5 font-semibold border-b-2 transition-colors cursor-pointer ${
            panelTab === "search"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Search
        </button>
        <button
          type="button"
          onClick={() => setPanelTab("saved")}
          className={`pb-2.5 font-semibold border-b-2 transition-colors cursor-pointer ${
            panelTab === "saved"
              ? "border-primary text-primary"
              : "border-transparent text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Saved searches ({savedSearches.length})
        </button>
      </div>

      {panelTab === "search" ? (
        <>
          {/* Filter Search Input + Header */}
          <div className="p-3.5 border-b border-outline-variant/20 space-y-3 shrink-0">
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-2.5 text-outline text-[16px] pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={filters.searchText}
                onChange={(e) =>
                  onChangeFilters({ ...filters, searchText: e.target.value })
                }
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-8 pr-7 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface placeholder:text-outline focus:bg-white focus:border-primary outline-hidden transition-colors"
              />
              {filters.searchText && (
                <button
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, searchText: "" })}
                  className="absolute right-2 text-outline hover:text-on-surface cursor-pointer"
                  aria-label="Clear search text"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-on-surface">Filters</span>
                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    title="Clear all filters"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-bold text-on-surface hover:bg-error-container hover:text-on-error-container transition-colors cursor-pointer"
                  >
                    <span>{activeCount}</span>
                    <span>×</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="text-[11px] font-semibold text-outline hover:text-error cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleMoreFilters}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    showMoreFilters
                      ? "bg-primary-fixed/60 border-primary/30 text-primary"
                      : "bg-surface-container-low border-outline-variant/30 text-on-surface hover:bg-surface-container"
                  }`}
                >
                  More Filters
                </button>
              </div>
            </div>
          </div>

          {/* Independently Scrollable Accordion Categories */}
          <div className="flex-1 overflow-y-auto">
            {context === "people" && (
              <>
                <FilterCategory
                  title="Location"
                  icon="location_on"
                  selectedValues={filters.region}
                  options={["Europe", "North America", "MENA"]}
                  onToggleValue={(v) => toggleArrayValue("region", v)}
                  onClearCategory={() => clearArrayKey("region")}
                  defaultOpen
                />
                <FilterCategory
                  title="Seniority"
                  icon="military_tech"
                  selectedValues={filters.seniority}
                  options={["C-Level", "VP-Level", "Director", "Founder"]}
                  onToggleValue={(v) => toggleArrayValue("seniority", v)}
                  onClearCategory={() => clearArrayKey("seniority")}
                  defaultOpen
                />
                <FilterCategory
                  title="Department / Function"
                  icon="workspaces"
                  selectedValues={filters.department}
                  options={[
                    "Engineering",
                    "Sales & RevOps",
                    "Operations",
                    "Marketing",
                    "Product",
                  ]}
                  onToggleValue={(v) => toggleArrayValue("department", v)}
                  onClearCategory={() => clearArrayKey("department")}
                />
                <FilterCategory
                  title="Email Availability"
                  icon="verified_user"
                  selectedValues={filters.emailStatus}
                  options={["Verified", "Available", "Unavailable"]}
                  onToggleValue={(v) => toggleArrayValue("emailStatus", v)}
                  onClearCategory={() => clearArrayKey("emailStatus")}
                />
                <FilterCategory
                  title="Company Industry"
                  icon="category"
                  selectedValues={filters.industry}
                  options={[
                    "Financial Infrastructure",
                    "B2B SaaS",
                    "Fintech & Payments",
                    "Global Payments",
                    "Management Consulting",
                  ]}
                  onToggleValue={(v) => toggleArrayValue("industry", v)}
                  onClearCategory={() => clearArrayKey("industry")}
                />
                {showMoreFilters && (
                  <>
                    <FilterCategory
                      title="Company Size"
                      icon="groups"
                      selectedValues={filters.employeeRange}
                      options={["11-50", "51-100", "101-500", "501-1000", "1000+"]}
                      onToggleValue={(v) => toggleArrayValue("employeeRange", v)}
                      onClearCategory={() => clearArrayKey("employeeRange")}
                    />
                    <FilterCategory
                      title="Data Source"
                      icon="database"
                      selectedValues={filters.source}
                      options={[
                        "Companies House",
                        "Licensed",
                        "Business Registry",
                        "Directory",
                      ]}
                      onToggleValue={(v) => toggleArrayValue("source", v)}
                      onClearCategory={() => clearArrayKey("source")}
                    />
                  </>
                )}
              </>
            )}

            {context === "companies" && (
              <>
                <FilterCategory
                  title="Account Location"
                  icon="location_on"
                  selectedValues={filters.region}
                  options={["Europe", "North America", "MENA"]}
                  onToggleValue={(v) => toggleArrayValue("region", v)}
                  onClearCategory={() => clearArrayKey("region")}
                  defaultOpen
                />
                <FilterCategory
                  title="# Employees"
                  icon="groups"
                  selectedValues={filters.employeeRange}
                  options={["11-50", "51-100", "101-500", "501-1000", "1000+"]}
                  onToggleValue={(v) => toggleArrayValue("employeeRange", v)}
                  onClearCategory={() => clearArrayKey("employeeRange")}
                  defaultOpen
                />
                <FilterCategory
                  title="Industry & Keywords"
                  icon="domain"
                  selectedValues={filters.industry}
                  options={[
                    "Financial Infrastructure",
                    "Management Consulting",
                    "Supply Chain & Logistics",
                    "B2B SaaS",
                    "Cloud Infrastructure",
                  ]}
                  onToggleValue={(v) => toggleArrayValue("industry", v)}
                  onClearCategory={() => clearArrayKey("industry")}
                />
                <div className="border-b border-outline-variant/20 px-3.5 py-2.5">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                      <span className="material-symbols-outlined text-[16px] text-secondary">
                        bar_chart
                      </span>
                      <span>Has Buying Signals</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={filters.hasBuyingSignalOnly}
                      onChange={(e) =>
                        onChangeFilters({
                          ...filters,
                          hasBuyingSignalOnly: e.target.checked,
                        })
                      }
                      className="rounded accent-primary cursor-pointer"
                    />
                  </label>
                </div>
                <FilterCategory
                  title="Technologies"
                  icon="memory"
                  selectedValues={filters.technology}
                  options={["AWS", "PostgreSQL", "HubSpot", "Salesforce", "Kubernetes"]}
                  onToggleValue={(v) => toggleArrayValue("technology", v)}
                  onClearCategory={() => clearArrayKey("technology")}
                />
                {showMoreFilters && (
                  <FilterCategory
                    title="Company Type"
                    icon="apartment"
                    selectedValues={filters.companyType}
                    options={["Private", "Venture-Backed", "Public"]}
                    onToggleValue={(v) => toggleArrayValue("companyType", v)}
                    onClearCategory={() => clearArrayKey("companyType")}
                  />
                )}
              </>
            )}

            {context === "signals" && (
              <>
                <FilterCategory
                  title="Signal Type"
                  icon="bolt"
                  selectedValues={filters.signalType}
                  options={[
                    "Hiring Activity",
                    "Project / RFP",
                    "Expansion",
                    "Product Launch",
                    "Funding Event",
                    "Tech Adoption",
                  ]}
                  onToggleValue={(v) => toggleArrayValue("signalType", v)}
                  onClearCategory={() => clearArrayKey("signalType")}
                  defaultOpen
                />
                <FilterCategory
                  title="Observation Date"
                  icon="calendar_today"
                  selectedValues={filters.observationWindow}
                  options={["Last 7 days", "Last 30 days"]}
                  onToggleValue={(v) => toggleArrayValue("observationWindow", v)}
                  onClearCategory={() => clearArrayKey("observationWindow")}
                  defaultOpen
                />
                <FilterCategory
                  title="Geography"
                  icon="public"
                  selectedValues={filters.region}
                  options={["Europe", "North America", "MENA"]}
                  onToggleValue={(v) => toggleArrayValue("region", v)}
                  onClearCategory={() => clearArrayKey("region")}
                />
                <FilterCategory
                  title="Confidence"
                  icon="verified"
                  selectedValues={filters.confidence}
                  options={["High", "Medium", "Low"]}
                  onToggleValue={(v) => toggleArrayValue("confidence", v)}
                  onClearCategory={() => clearArrayKey("confidence")}
                />
              </>
            )}
          </div>

          {/* Save Search Footer */}
          <div className="p-3 border-t border-outline-variant/20 bg-surface-container-lowest shrink-0">
            <button
              type="button"
              onClick={onOpenSaveSearch}
              className="w-full h-9 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">bookmark_add</span>
              <span>Save Search</span>
            </button>
          </div>
        </>
      ) : (
        /* Saved Searches quick list inside filter panel */
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {savedSearches.length === 0 ? (
            <p className="text-xs text-outline text-center py-6">
              No saved searches yet. Apply filters and click Save Search.
            </p>
          ) : (
            savedSearches.map((ss) => (
              <div
                key={ss.id}
                className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/20 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onApplySavedSearch(ss)}
                    className="text-xs font-bold text-on-surface hover:text-primary text-left cursor-pointer"
                  >
                    {ss.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedSearch(ss.id)}
                    className="text-outline hover:text-error cursor-pointer"
                    title="Delete saved search"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete</span>
                  </button>
                </div>
                <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                  <span className="capitalize font-semibold">{ss.context}</span>
                  <span>Saved {ss.createdAt}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </aside>
  );
}
