import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import {
  DEMO_ACCOUNT_COOKIE,
  isDemoModeEnabled,
  isValidDemoAccountId,
} from "@/lib/demo/demo-accounts";

const isAdminRoute = createRouteMatcher(["/super-admin(.*)"]);

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/people-discovery(.*)",
  "/contact-intelligence(.*)",
  "/analytics(.*)",
  "/settings(.*)",
  "/business(.*)",
  "/leads(.*)",
  "/outreach(.*)",
  "/conversations(.*)",
  "/opportunities(.*)",
  "/help(.*)",
  "/super-admin(.*)",
  "/workspace(.*)",
  "/onboarding(.*)",
  "/design-system(.*)",
  "/automation(.*)",
  "/automation-studio(.*)",
]);

export default clerkMiddleware(async (auth, request) => {
  if (isProtectedRoute(request)) {
    const demoCookie = request.cookies.get(DEMO_ACCOUNT_COOKIE)?.value;
    if (isDemoModeEnabled() && isValidDemoAccountId(demoCookie)) {
      if (isAdminRoute(request) && demoCookie !== "super_admin") {
        await auth.protect();
        return;
      }
      return;
    }
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API and Clerk's frontend API proxy routes.
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
