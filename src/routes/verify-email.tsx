import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { verifyEmail } from "@/lib/guardian-auth";

export const Route = createFileRoute("/verify-email")({
  validateSearch: z.object({ token: z.string().optional() }),
  head: () => ({ meta: [{ title: "Verify email — StudentPay" }] }),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { token } = Route.useSearch();
  const [state, setState] = useState<"working" | "ok" | "failed">(token ? "working" : "failed");
  const [message, setMessage] = useState(token ? "" : "This link is incomplete.");
  const once = useRef(false);

  useEffect(() => {
    if (!token || once.current) return;
    once.current = true;
    verifyEmail(token)
      .then(() => setState("ok"))
      .catch((e: Error) => {
        setState("failed");
        setMessage(e.message);
      });
  }, [token]);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo />
      </header>
      <main className="mx-auto max-w-md px-6 text-center">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
          {state === "working" && (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <h1 className="mt-4 font-display text-xl font-semibold">Verifying your email…</h1>
            </>
          )}
          {state === "ok" && (
            <>
              <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
              <h1 className="mt-4 font-display text-xl font-semibold">Email verified</h1>
              <p className="mt-1 text-sm text-muted-foreground">You can sign in now.</p>
            </>
          )}
          {state === "failed" && (
            <>
              <XCircle className="mx-auto h-12 w-12 text-destructive" />
              <h1 className="mt-4 font-display text-xl font-semibold">Link not valid</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {message || "This link is invalid or has expired."} Sign in to get a new link.
              </p>
            </>
          )}
          <Link
            to="/guardian/auth"
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow"
          >
            Go to sign in
          </Link>
        </div>
      </main>
    </div>
  );
}
