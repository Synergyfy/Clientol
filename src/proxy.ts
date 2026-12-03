import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/people-discovery(.*)",
  "/settings(.*)",
  "/business(.*)",
  "/leads(.*)",
  "/workspace(.*)",
  "/onboarding(.*)",
  "/design-system(.*)",
]);

export default clerkMiddleware(async (auth, request) => {
  if (isProtectedRoute(request)) {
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
