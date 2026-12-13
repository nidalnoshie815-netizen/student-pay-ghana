import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { SettingsPageShell, SettingsCard } from "@/components/SettingsPage";
import { useGuardian } from "@/hooks/use-guardian";
import { setWalletPin } from "@/lib/guardian-auth";

export const Route = createFileRoute("/settings/change-pin")({
  head: () => ({
    meta: [{ title: "Change PIN — StudentPay" }],
  }),
  component: ChangePinPage,
});

function ChangePinPage() {
  const navigate = useNavigate();
  const guardian = useGuardian();
  const hasPin = !!guardian?.hasWalletPin;
  const [totp, setTotp] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!guardian) navigate({ to: "/guardian/auth" });
  }, [guardian, navigate]);

  if (!guardian) return null;

  if (guardian.role !== "student") {
    return (
      <SettingsPageShell title="Wallet PIN" subtitle="Only students have a wallet PIN.">
        <SettingsCard>
          <p className="text-sm text-muted-foreground">
            Students use a 4-digit PIN to approve vendor payments and cash withdrawals. Your account
            is protected by your password instead.
          </p>
        </SettingsCard>
      </SettingsPageShell>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length !== 4 || !/^\d{4}$/.test(next)) {
      toast.error("PIN must be 4 digits");
      return;
    }
    if (!current) {
      toast.error("Enter your account password");
      return;
    }
    if (next !== confirm) {
      toast.error("PINs do not match");
      return;
    }
    setSaving(true);
    try {
      await setWalletPin({
        password: current,
        totpCode: guardian?.twoFactorEnabled ? totp : undefined,
        newPin: next,
      });
      toast.success(hasPin ? "PIN changed" : "PIN set");
      setCurrent("");
      setNext("");
      setConfirm("");
      setTotp("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update PIN");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsPageShell
      title={hasPin ? "Change PIN" : "Set PIN"}
      subtitle="Your 4-digit PIN approves vendor payments and cash withdrawals. Never share it, even with a vendor."
    >
      <form onSubmit={handleSubmit}>
        <SettingsCard>
          <label className="text-xs font-medium text-muted-foreground">Account password</label>
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="input-field mt-1"
          />
          {guardian.twoFactorEnabled ? (
            <>
              <label className="mt-4 block text-xs font-medium text-muted-foreground">
                Authenticator code
              </label>
              <input
                inputMode="numeric"
                maxLength={6}
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))}
                className="input-field mt-1 text-center font-mono tracking-[0.4em]"
              />
            </>
          ) : null}
          <label className="mt-4 block text-xs font-medium text-muted-foreground">New PIN</label>
          <input
            inputMode="numeric"
            maxLength={4}
            value={next}
            onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))}
            className="input-field mt-1 text-center font-mono tracking-[0.6em]"
          />
          <label className="mt-4 block text-xs font-medium text-muted-foreground">
            Confirm PIN
          </label>
          <input
            inputMode="numeric"
            maxLength={4}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ""))}
            className="input-field mt-1 text-center font-mono tracking-[0.6em]"
          />
        </SettingsCard>

        <button
          disabled={saving}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow transition hover:scale-[1.01] disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Saving…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" /> {hasPin ? "Update PIN" : "Set PIN"}
            </>
          )}
        </button>
      </form>
    </SettingsPageShell>
  );
}
