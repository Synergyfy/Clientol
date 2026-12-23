"use client";

import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import TagInput from "@/components/ui/TagInput";
import {
  CURRENCY_OPTIONS,
  DELIVERY_MODEL_OPTIONS,
  EMPTY_SERVICE,
  ENGAGEMENT_TYPE_OPTIONS,
  type Service,
  type ServiceInput,
  emptyToNull,
  serviceToInput,
} from "@/lib/business-types";
import { formatApiError } from "@/lib/display";

interface ServicesManagerProps {
  services: Service[];
  onChange: (services: Service[]) => void;
  onSuccess: (message: string) => void;
}

const fieldClass =
  "h-11 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 sm:h-10";

function parsePrice(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error("Prices must be non-negative numbers.");
  }
  return parsed;
}

function formatPrice(service: Service): string {
  if (service.min_price === null && service.max_price === null) {
    return "Pricing on request";
  }
  const min = service.min_price?.toLocaleString() ?? "—";
  const max = service.max_price?.toLocaleString() ?? "—";
  return `${service.currency} ${min} – ${max}`;
}

export default function ServicesManager({
  services,
  onChange,
  onSuccess,
}: ServicesManagerProps) {
  const { api, workspace } = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ServiceInput>({ ...EMPTY_SERVICE });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ServiceInput>(key: K, value: ServiceInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const startCreate = () => {
    setForm({ ...EMPTY_SERVICE });
    setEditingId(null);
    setAdvancedOpen(false);
    setShowForm(true);
    setError(null);
    setRemovingId(null);
  };

  const startEdit = (service: Service) => {
    const input = serviceToInput(service);
    setForm(input);
    setEditingId(service.id);
    setAdvancedOpen(
      Boolean(
        input.coverage_regions.length > 0 ||
          input.min_price ||
          input.max_price ||
          input.delivery_model !== "remote" ||
          input.engagement_type !== "project" ||
          !input.is_active
      )
    );
    setShowForm(true);
    setError(null);
    setRemovingId(null);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

    if (!form.name.trim()) {
      setError("Service name is required.");
      return;
    }

    let minPrice: number | null;
    let maxPrice: number | null;
    try {
      minPrice = parsePrice(form.min_price);
      maxPrice = parsePrice(form.max_price);
    } catch (priceError) {
      setError(
        priceError instanceof Error ? priceError.message : "Enter a valid price."
      );
      return;
    }
    if (minPrice !== null && maxPrice !== null && maxPrice < minPrice) {
      setError("Maximum price must be greater than or equal to minimum price.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: emptyToNull(form.description),
        categories: form.categories,
        delivery_model: form.delivery_model,
        coverage_regions: form.coverage_regions,
        engagement_type: form.engagement_type,
        min_price: minPrice,
        max_price: maxPrice,
        currency: form.currency.toUpperCase(),
        is_active: form.is_active,
      };

      if (editingId) {
        const updated = await api.patch<Service>(
          `/workspaces/${workspace.id}/services/${editingId}`,
          payload
        );
        onChange(services.map((item) => (item.id === updated.id ? updated : item)));
        onSuccess("Service updated.");
      } else {
        const created = await api.post<Service>(
          `/workspaces/${workspace.id}/services`,
          payload
        );
        onChange([created, ...services]);
        onSuccess("Service added.");
      }
      closeForm();
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save the service."));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (service: Service) => {
    if (!workspace || busyId) return;
    setBusyId(service.id);
    setError(null);
    try {
      const updated = await api.patch<Service>(
        `/workspaces/${workspace.id}/services/${service.id}`,
        { is_active: !service.is_active }
      );
      onChange(services.map((item) => (item.id === updated.id ? updated : item)));
      onSuccess(updated.is_active ? "Service restored." : "Service removed.");
    } catch (toggleError) {
      setError(formatApiError(toggleError, "Unable to update the service."));
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = async (service: Service) => {
    if (!workspace || busyId) return;
    setBusyId(service.id);
    setError(null);
    try {
      const updated = await api.patch<Service>(
        `/workspaces/${workspace.id}/services/${service.id}`,
        { is_active: false }
      );
      onChange(services.map((item) => (item.id === updated.id ? updated : item)));
      setRemovingId(null);
      onSuccess(
        "Service removed (deactivated). Existing campaign references are preserved."
      );
    } catch (removeError) {
      setError(formatApiError(removeError, "Unable to remove the service."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-on-surface">
            Services &amp; offerings
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Add what you sell so Clientol can match it to relevant potential
            clients. Removing a service deactivates it and keeps its history.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-container sm:w-auto"
          >
            <span className="material-symbols-outlined text-[17px]">add</span>
            Add service
          </button>
        )}
      </div>

      {error && (
        <p
          className="rounded-xl border border-error/20 bg-error-container/20 px-3.5 py-2.5 text-xs text-error"
          role="alert"
        >
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-primary/20 bg-surface-container-lowest p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
              {editingId ? "Edit service" : "New service"}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              className="min-h-9 px-2 text-xs font-semibold text-outline hover:text-on-surface"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="service-name"
                className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
              >
                Service name <span className="text-error">*</span>
                <span className="rounded bg-primary-fixed px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-primary-fixed-variant">
                  Required
                </span>
              </label>
              <input
                id="service-name"
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
                placeholder="e.g. Revenue operations audit"
                className={fieldClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="service-description"
                className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
              >
                Description
                <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                  Recommended
                </span>
              </label>
              <textarea
                id="service-description"
                rows={3}
                maxLength={2000}
                value={form.description}
                onChange={(event) => set("description", event.target.value)}
                placeholder="What the service includes, who it is for and the outcome."
                className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2.5 text-sm outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 resize-y"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="service-categories"
                className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
              >
                Categories / expertise
                <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                  Recommended
                </span>
              </label>
              <TagInput
                id="service-categories"
                value={form.categories}
                onChange={(value) => set("categories", value)}
                placeholder="e.g. Branding, Graphic Design"
                maxItems={10}
              />
              <p className="mt-1 text-[10px] text-outline">
                Add a few keywords that describe your expertise.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low">
            <button
              type="button"
              onClick={() => setAdvancedOpen((open) => !open)}
              aria-expanded={advancedOpen}
              className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 text-left text-xs font-bold text-on-surface"
            >
              <span>More details (optional)</span>
              <span className="material-symbols-outlined text-[18px] text-outline">
                {advancedOpen ? "expand_less" : "expand_more"}
              </span>
            </button>
            {advancedOpen ? (
              <div className="grid grid-cols-1 gap-3.5 border-t border-outline-variant/20 px-3.5 pb-4 pt-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="service-delivery"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Delivery model
                  </label>
                  <select
                    id="service-delivery"
                    value={form.delivery_model}
                    onChange={(event) =>
                      set(
                        "delivery_model",
                        event.target.value as ServiceInput["delivery_model"]
                      )
                    }
                    className={fieldClass}
                  >
                    {DELIVERY_MODEL_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="service-engagement"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Engagement type
                  </label>
                  <select
                    id="service-engagement"
                    value={form.engagement_type}
                    onChange={(event) =>
                      set(
                        "engagement_type",
                        event.target.value as ServiceInput["engagement_type"]
                      )
                    }
                    className={fieldClass}
                  >
                    {ENGAGEMENT_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="service-coverage"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Geographic coverage
                  </label>
                  <TagInput
                    id="service-coverage"
                    value={form.coverage_regions}
                    onChange={(value) => set("coverage_regions", value)}
                    placeholder="e.g. UK, Europe"
                    maxItems={30}
                  />
                </div>
                <div>
                  <label
                    htmlFor="service-min-price"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Minimum price
                  </label>
                  <input
                    id="service-min-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.min_price}
                    onChange={(event) => set("min_price", event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="service-max-price"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Maximum price
                  </label>
                  <input
                    id="service-max-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.max_price}
                    onChange={(event) => set("max_price", event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="service-currency"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Currency
                  </label>
                  <select
                    id="service-currency"
                    value={form.currency}
                    onChange={(event) => set("currency", event.target.value)}
                    className={fieldClass}
                  >
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex min-h-11 items-center gap-2 self-end text-xs font-semibold text-on-surface">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(event) => set("is_active", event.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Active service
                </label>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeForm}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface hover:bg-surface-container"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-xs font-bold text-on-primary hover:bg-primary-container disabled:cursor-default disabled:opacity-50"
            >
              {saving
                ? "Saving…"
                : editingId
                  ? "Save changes"
                  : "Add service"}
            </button>
          </div>
        </form>
      )}

      {services.length === 0 && !showForm ? (
        <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8 text-center">
          <span className="material-symbols-outlined text-2xl text-outline">sell</span>
          <p className="text-sm font-bold text-on-surface mt-2">No services yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-on-surface-variant">
            Add at least one offering so Clientol can later match it to potential
            clients.
          </p>
          <button
            type="button"
            onClick={startCreate}
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
          >
            <span className="material-symbols-outlined text-[17px]">add</span>
            Add your first service
          </button>
        </div>
      ) : null}

      {services.length > 0 ? (
        <div className="space-y-2.5">
          {services.map((service) => (
            <div
              key={service.id}
              className={`rounded-2xl border p-4 ${
                service.is_active
                  ? "border-outline-variant/25 bg-surface-container-lowest"
                  : "border-outline-variant/20 bg-surface-container-low opacity-85"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-on-surface break-words">
                      {service.name}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                        service.is_active
                          ? "bg-secondary-fixed text-on-secondary-fixed"
                          : "bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      {service.is_active ? "Active" : "Removed"}
                    </span>
                  </div>
                  {service.description && (
                    <p className="mt-1 text-xs text-on-surface-variant leading-relaxed">
                      {service.description}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] font-semibold text-primary">
                    {formatPrice(service)}
                  </p>
                  {service.categories.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {service.categories.map((category) => (
                        <span
                          key={category}
                          className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] text-on-surface-variant"
                        >
                          {category}
                        </span>
                      ))}
                    </div>
                  )}
                  {service.coverage_regions.length > 0 && (
                    <p className="mt-1.5 text-[10px] text-on-surface-variant">
                      Coverage: {service.coverage_regions.join(", ")}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(service)}
                    className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-outline-variant/30 px-3 text-[11px] font-semibold text-primary hover:bg-primary-fixed/40 sm:flex-none"
                  >
                    Edit
                  </button>
                  {service.is_active ? (
                    <button
                      type="button"
                      onClick={() =>
                        setRemovingId((current) =>
                          current === service.id ? null : service.id
                        )
                      }
                      disabled={busyId === service.id}
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-error/20 px-3 text-[11px] font-semibold text-error hover:bg-error-container/20 disabled:opacity-50 sm:flex-none"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void toggleActive(service)}
                      disabled={busyId === service.id}
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-outline-variant/30 px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50 sm:flex-none"
                    >
                      {busyId === service.id ? "Updating…" : "Restore"}
                    </button>
                  )}
                </div>
              </div>
              {removingId === service.id ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-bold text-amber-900">
                    Remove this service?
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-amber-800">
                    The service will be deactivated and kept for history. Existing
                    campaign references remain valid. You can restore it later.
                  </p>
                  <div className="mt-2.5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setRemovingId(null)}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-amber-300 bg-white px-3 text-[11px] font-bold text-amber-900"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void confirmRemove(service)}
                      disabled={busyId === service.id}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg bg-error px-3 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      {busyId === service.id ? "Removing…" : "Remove service"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
