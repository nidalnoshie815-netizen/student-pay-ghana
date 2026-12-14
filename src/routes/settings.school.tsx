import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Copy } from "lucide-react";
import { SettingsPageShell, SettingsCard } from "@/components/SettingsPage";
import { useGuardian } from "@/hooks/use-guardian";
import { createLinkCode, linkChild, unlinkChild } from "@/lib/guardian-auth";

export const Route = createFileRoute("/settings/school")({
  head: () => ({
    meta: [
      { title: "School Information — StudentPay" },
      { name: "description", content: "Manage your linked students and their schools." },
    ],
  }),
  component: SchoolInfoPage,
});

function SchoolInfoPage() {
  const navigate = useNavigate();
  const guardian = useGuardian();
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [myCode, setMyCode] = useState<{ code: string; expiresAt: string } | null>(null);

  useEffect(() => {
    if (!guardian) navigate({ to: "/guardian/auth" });
  }, [guardian, navigate]);

  if (!guardian) return null;

  // Students: create a one-time code for a parent to link to them.
  if (guardian.role === "student") {
    async function makeCode() {
      setSaving(true);
      try {
        setMyCode(await createLinkCode());
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not create a code");
      } finally {
        setSaving(false);
      }
    }
    return (
      <SettingsPageShell
        title="School Information"
        subtitle={
          guardian.schoolApproved
            ? "Your school has approved your account."
            : "Your school still needs to approve your account before your wallet can be funded."
        }
      >
        <SettingsCard>
          <p className="text-sm text-muted-foreground">
            To let a parent or guardian top up your wallet, create a link code and give it to them.
            It works once and expires after 15 minutes.
          </p>
          {myCode ? (
            <div className="mt-4 rounded-xl border border-border p-4 text-center">
              <div className="font-mono text-2xl font-bold tracking-[0.3em]">{myCode.code}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Expires {new Date(myCode.expiresAt).toLocaleTimeString()}
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(myCode.code);
                  toast.success("Code copied");
                }}
                className="mt-3 inline-flex items-center gap-1.5 text-xs text-primary"
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
            </div>
          ) : null}
        </SettingsCard>
        <button
          type="button"
          onClick={makeCode}
          disabled={saving}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow transition hover:scale-[1.01] disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {myCode ? "Create a new code" : "Create link code"}
        </button>
      </SettingsPageShell>
    );
  }

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 6) return toast.error("Enter the code from your child's app");
    setSaving(true);
    try {
      await linkChild(code);
      setCode("");
      toast.success("Child linked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not link child");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlink(linkId?: string) {
    if (!linkId) return;
    setSaving(true);
    try {
      await unlinkChild(linkId);
      toast.success("Child removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove child");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsPageShell
      title="School Information"
      subtitle="Children linked to your account. Your child creates a link code in their app."
    >
      <SettingsCard>
        <div className="space-y-4">
          {guardian.students.length === 0 ? (
            <p className="text-sm text-muted-foreground">No children linked yet.</p>
          ) : null}
          {guardian.students.map((s, i) => (
            <div key={s.studentId} className="rounded-xl border border-border p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Child {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => handleUnlink(s.linkId)}
                  disabled={saving}
                  className="rounded-md p-1 text-muted-foreground hover:text-destructive"
                  aria-label="Remove"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 font-semibold">{s.name}</div>
              <div className="text-xs text-muted-foreground">{s.school || "School not set"}</div>
            </div>
          ))}
        </div>
      </SettingsCard>

      <form onSubmit={handleLink}>
        <SettingsCard>
          <label className="block text-xs font-medium text-muted-foreground">Link code</label>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. 7KQ2M9XA"
            maxLength={12}
            className="input-field mt-1 font-mono tracking-widest"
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
              <Plus className="h-4 w-4" /> Link child
            </>
          )}
        </button>
      </form>
    </SettingsPageShell>
  );
}
