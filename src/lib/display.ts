import { ApiError } from "@/lib/api";

export function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function formatRole(role?: string | null): string {
  if (!role) return "Workspace member";
  return role
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatApiError(
  error: unknown,
  fallback = "The request could not be completed."
): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  if (Array.isArray(error.details)) {
    const first = error.details[0] as
      | { field?: string; message?: string }
      | undefined;
    if (first?.message) {
      return first.field ? `${first.field}: ${first.message}` : first.message;
    }
  }

  if (error.status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (error.status === 403) {
    return "You do not have permission to perform this action.";
  }
  return error.message || fallback;
}
