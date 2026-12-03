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
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ServiceInput>(key: K, value: ServiceInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const startCreate = () => {
    setForm({ ...EMPTY_SERVICE });
    setEditingId(null);
    setShowForm(true);
    setError(null);
  };

  const startEdit = (service: Service) => {
    setForm(serviceToInput(service));
    setEditingId(service.id);
    setShowForm(true);
    setError(null);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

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
        min_price: parsePrice(form.min_price),
        max_price: parsePrice(form.max_price),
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
      onSuccess(updated.is_active ? "Service activated." : "Service deactivated.");
    } catch (toggleError) {
      setError(formatApiError(toggleError, "Unable to update the service."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Services and offerings</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Add what you sell. Deactivate rather than delete so future campaigns
            keep a stable reference.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-on-primary hover:bg-primary-container"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            Add service
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error" role="alert">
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
            <button type="button" onClick={closeForm} className="text-xs font-semibold text-outline hover:text-on-surface">
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="service-name" className="block text-xs font-bold text-on-surface mb-1">
                Name <span className="text-error">*</span>
              </label>
              <input
                id="service-name"
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
                placeholder="e.g. Revenue operations audit"
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="service-description" className="block text-xs font-bold text-on-surface mb-1">
                Description <span className="font-normal text-outline">(optional)</span>
              </label>
              <textarea
                id="service-description"
                rows={2}
                maxLength={2000}
                value={form.description}
                onChange={(event) => set("description", event.target.value)}
                className="w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 py-2 text-xs outline-hidden focus:border-primary resize-y"
              />
            </div>

            <div>
              <label htmlFor="service-categories" className="block text-xs font-bold text-on-surface mb-1">
                Categories
              </label>
              <TagInput
                id="service-categories"
                value={form.categories}
                onChange={(value) => set("categories", value)}
                placeholder="e.g. RevOps, Consulting"
                maxItems={10}
              />
            </div>

            <div>
              <label htmlFor="service-coverage" className="block text-xs font-bold text-on-surface mb-1">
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
              <label htmlFor="service-delivery" className="block text-xs font-bold text-on-surface mb-1">
                Delivery model
              </label>
              <select
                id="service-delivery"
                value={form.delivery_model}
                onChange={(event) =>
                  set("delivery_model", event.target.value as ServiceInput["delivery_model"])
                }
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              >
                {DELIVERY_MODEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="service-engagement" className="block text-xs font-bold text-on-surface mb-1">
                Engagement type
              </label>
              <select
                id="service-engagement"
                value={form.engagement_type}
                onChange={(event) =>
                  set("engagement_type", event.target.value as ServiceInput["engagement_type"])
                }
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              >
                {ENGAGEMENT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="service-min-price" className="block text-xs font-bold text-on-surface mb-1">
                Minimum price <span className="font-normal text-outline">(optional)</span>
              </label>
              <input
                id="service-min-price"
                type="number"
                min="0"
                step="0.01"
                value={form.min_price}
                onChange={(event) => set("min_price", event.target.value)}
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              />
            </div>

            <div>
              <label htmlFor="service-max-price" className="block text-xs font-bold text-on-surface mb-1">
                Maximum price <span className="font-normal text-outline">(optional)</span>
              </label>
              <input
                id="service-max-price"
                type="number"
                min="0"
                step="0.01"
                value={form.max_price}
                onChange={(event) => set("max_price", event.target.value)}
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              />
            </div>

            <div>
              <label htmlFor="service-currency" className="block text-xs font-bold text-on-surface mb-1">
                Currency
              </label>
              <select
                id="service-currency"
                value={form.currency}
                onChange={(event) => set("currency", event.target.value)}
                className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
              >
                {CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>{currency}</option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 pt-5 text-xs text-on-surface">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => set("is_active", event.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Active service
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="h-9 rounded-lg bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-container disabled:opacity-50"
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Create service"}
            </button>
          </div>
        </form>
      )}

      {services.length === 0 && !showForm ? (
        <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
          <span className="material-symbols-outlined text-2xl text-outline">sell</span>
          <p className="text-sm font-bold text-on-surface mt-2">No services yet</p>
          <p className="text-xs text-on-surface-variant mt-1">
            Add at least one offering so Clientol can later match it to prospects.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {services.map((service) => (
            <div
              key={service.id}
              className={`rounded-xl border p-4 ${
                service.is_active
                  ? "border-outline-variant/25 bg-surface-container-lowest"
                  : "border-outline-variant/20 bg-surface-container-low opacity-80"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-on-surface truncate">{service.name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                        service.is_active
                          ? "bg-secondary-fixed text-on-secondary-fixed"
                          : "bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      {service.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  {service.description && (
                    <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">{service.description}</p>
                  )}
                  <p className="text-[11px] text-primary font-semibold mt-1">{formatPrice(service)}</p>
                  {service.categories.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {service.categories.map((category) => (
                        <span key={category} className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] text-on-surface-variant">
                          {category}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(service)}
                    className="rounded px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary-fixed/40"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleActive(service)}
                    disabled={busyId === service.id}
                    className="rounded px-2 py-1 text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
                  >
                    {busyId === service.id
                      ? "Updating…"
                      : service.is_active
                      ? "Deactivate"
                      : "Activate"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
