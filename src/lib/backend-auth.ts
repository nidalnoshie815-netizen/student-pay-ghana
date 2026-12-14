// Sends the Studentpay backend login with this site's server function calls
// (replaces the old Supabase session). Registered in src/start.ts.
import { createMiddleware } from "@tanstack/react-start";
import { getAccessToken } from "@/lib/api";

export const attachBackendAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const token = getAccessToken();
  return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
});
