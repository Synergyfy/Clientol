// Route prefixes that render their own application chrome (dashboard sidebar,
// headers, mobile nav, admin console shell) rather than the public marketing
// Navbar and Footer.
const APP_ROUTE_PREFIXES = [
  "/admin",
  "/analytics",
  "/automation",
  "/automation-studio",
  "/business",
  "/contact-intelligence",
  "/conversations",
  "/dashboard",
  "/design-system",
  "/forgot-password",
  "/help",
  "/leads",
  "/login",
  "/onboarding",
  "/opportunities",
  "/outreach",
  "/people-discovery",
  "/register",
  "/settings",
  "/super-admin",
  "/workspace",
] as const;

export function isAppRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return APP_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
