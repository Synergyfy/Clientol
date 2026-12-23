import type { BusinessProfile, ICP, Service } from "./business-types";

export interface CompletionGroup {
  completed: number;
  total: number;
  missing: string[];
}

export interface BusinessProfileCompletion {
  required: CompletionGroup;
  recommended: CompletionGroup;
  optional: CompletionGroup;
  requiredComplete: boolean;
  activeServicesCount: number;
}

/**
 * Completion is derived from persisted profile/service data. Optional fields
 * never contribute to the required/recommended completion signals.
 */
export function getBusinessProfileCompletion(
  profile: BusinessProfile | null,
  services: Service[]
): BusinessProfileCompletion {
  const activeServicesCount = services.filter((service) => service.is_active).length;

  const requiredItems: { label: string; done: boolean }[] = [
    {
      label: "Business display name",
      done: Boolean(profile?.display_name?.trim()),
    },
    {
      label: "Business type",
      done: Boolean(profile?.business_type),
    },
    {
      label: "Primary country",
      done: Boolean(profile?.primary_country?.trim()),
    },
    {
      label: "Operating timezone",
      done: Boolean(profile?.operating_timezone?.trim()),
    },
  ];

  const recommendedItems: { label: string; done: boolean }[] = [
    {
      label: "Business description",
      done: Boolean(profile?.description?.trim()),
    },
    {
      label: "Website",
      done: Boolean(profile?.website_url?.trim()),
    },
    {
      label: "Business contact email",
      done: Boolean(profile?.primary_email?.trim()),
    },
    {
      label: "At least one active service",
      done: activeServicesCount > 0,
    },
  ];

  const optionalItems: { label: string; done: boolean }[] = [
    {
      label: "Trading name",
      done: Boolean(profile?.trading_name?.trim()),
    },
    {
      label: "Logo URL",
      done: Boolean(profile?.logo_url?.trim()),
    },
  ];

  const summarize = (items: { label: string; done: boolean }[]): CompletionGroup => ({
    completed: items.filter((item) => item.done).length,
    total: items.length,
    missing: items.filter((item) => !item.done).map((item) => item.label),
  });

  const required = summarize(requiredItems);
  return {
    required,
    recommended: summarize(recommendedItems),
    optional: summarize(optionalItems),
    requiredComplete: required.completed === required.total,
    activeServicesCount,
  };
}

export function isBusinessProfileSufficient(
  profile: BusinessProfile | null
): boolean {
  return Boolean(
    profile &&
      profile.display_name?.trim() &&
      profile.business_type &&
      profile.primary_country?.trim() &&
      profile.operating_timezone?.trim()
  );
}

/**
 * Whether an Ideal Clients / ICP record has enough structured targeting to
 * guide discovery. Shared by Ideal Clients, Find Clients and the dashboard.
 */
export function hasIdealClientsPreferences(icp: ICP | null | undefined): boolean {
  if (!icp) return false;
  return Boolean(
    icp.name?.trim() &&
      (icp.target_industries.length > 0 ||
        icp.target_countries.length > 0 ||
        icp.target_regions.length > 0 ||
        icp.target_job_titles.length > 0 ||
        icp.company_size_ranges.length > 0 ||
        icp.company_types.length > 0)
  );
}
