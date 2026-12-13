import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { formatGHS } from "@/lib/mock-store";
import { api, type TopUp } from "@/lib/api";

const search = z.object({
  reference: z.string().optional(),
  trxref: z.string().optional(),
});

export const Route = createFileRoute("/payments/callback")({
  validateSearch: search,
  head: () => ({ meta: [{ title: "Payment status — StudentPay" }] }),
  component: PaymentCallback,
});

type State = "verifying" | "success" | "failed";

function PaymentCallback() {
  const { reference, trxref } = Route.useSearch();
  const ref = reference || trxref;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>("verifying");
  const [message, setMessage] = useState("Verifying your payment…");
  const [amount, setAmount] = useState<number | null>(null);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (!ref || !/^SP-[A-Z0-9]{16}$/.test(ref)) {
      setState("failed");
      setMessage("Missing payment reference.");
      return;
    }
    (async () => {
      try {
        // The backend confirms the payment with Paystack and credits the wallet.
        // Poll for a short while in case the mobile money approval is still in progress.
        for (let attempt = 0; attempt < 20; attempt++) {
          const topup = await api<TopUp>(`/topups/${ref}`);
          if (topup.status === "SUCCESS") {
            const ghs = topup.amount / 100;
            setAmount(ghs);
            setState("success");
            setMessage(`${formatGHS(ghs)} added to wallet.`);
            toast.success("Payment successful");
            void queryClient.invalidateQueries({ queryKey: ["wallet"] });
            void queryClient.invalidateQueries({ queryKey: ["wallet-history"] });
            return;
          }
          if (topup.status !== "PENDING") {
            setState("failed");
            setMessage(`Payment ${topup.status.toLowerCase()}.`);
            return;
          }
          setMessage("Waiting for your mobile money approval…");
          await new Promise((r) => setTimeout(r, 3000));
        }
        setState("failed");
        setMessage(
          "We have not received the payment yet. If money left your account, it will show in the wallet once Paystack confirms it.",
        );
      } catch (err) {
        setState("failed");
        setMessage(err instanceof Error ? err.message : "Verification failed");
      }
    })();
  }, [ref, queryClient]);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
      {state === "verifying" && (
        <>
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
          <h1 className="mt-4 font-display text-xl font-semibold">{message}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Please don't close this page.</p>
        </>
      )}
      {state === "success" && (
        <>
          <CheckCircle2 className="h-12 w-12 text-primary" />
          <h1 className="mt-4 font-display text-2xl font-bold">Payment successful</h1>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          {amount !== null && (
            <div className="mt-4 rounded-2xl border border-border bg-card px-6 py-4 text-3xl font-bold">
              {formatGHS(amount)}
            </div>
          )}
          <button
            onClick={() => navigate({ to: "/parent" })}
            className="mt-6 w-full rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow"
          >
            Back to dashboard
          </button>
        </>
      )}
      {state === "failed" && (
        <>
          <XCircle className="h-12 w-12 text-destructive" />
          <h1 className="mt-4 font-display text-2xl font-bold">Payment failed</h1>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          <button
            onClick={() => navigate({ to: "/add-money" })}
            className="mt-6 w-full rounded-xl border border-border bg-card py-3 font-semibold"
          >
            Try again
          </button>
        </>
      )}
    </div>
  );
}
