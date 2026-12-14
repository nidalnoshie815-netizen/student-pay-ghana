// Server side: only signed-in Studentpay users may call protected server functions.
// The token is checked by asking the backend who it belongs to.
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { API_URL } from "@/lib/api";

export const requireBackendAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const header = getRequest()?.headers.get("authorization") ?? "";
    if (!header.startsWith("Bearer ") || header.length < 20) {
      throw new Error("Unauthorized");
    }
    const base = (process.env.STUDENTPAY_API_URL || API_URL)
      .replace(/\/+$/, "")
      .replace(/\/api\/v1$/, "");
    if (!base) throw new Error("The Studentpay server address is not configured");
    const res = await fetch(`${base}/api/v1/users/me`, { headers: { Authorization: header } });
    if (!res.ok) throw new Error("Unauthorized");
    const me = (await res.json()) as { id: string; role: string };
    return next({ context: { userId: me.id, role: me.role } });
  },
);
