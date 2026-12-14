import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeCanvas } from "qrcode.react";
import { Logo } from "@/components/Logo";
import { useRequireRole } from "@/lib/roles";
import {
  listAllUsers,
  refreshCache,
  setUserSuspended,
  signOut,
  type AdminUser,
} from "@/lib/guardian-auth";
import {
  api,
  ApiError,
  formatGhsFromPesewas,
  type Paged,
  type Payout,
  type VendorInfo,
} from "@/lib/api";
import { StepUpDialog, type StepUpRequest } from "@/components/StepUpDialog";
import { PosDevicesAdmin } from "@/components/PosDevicesAdmin";
import { OldWebsiteImport } from "@/components/OldWebsiteImport";
import {
  LogOut,
  ShieldCheck,
  Users,
  ShieldAlert,
  ShieldOff,
  Store,
  Plus,
  Loader2,
  KeyRound,
  GraduationCap,
  Banknote,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — StudentPay" },
      {
        name: "description",
        content: "Platform admin: users, vendors, POS devices, payouts and approvals.",
      },
    ],
  }),
  component: AdminDashboard,
});

const API_ROLE_LABEL: Record<AdminUser["role"], string> = {
  PARENT: "Parent / Guardian",
  STUDENT: "Student",
  VENDOR: "Vendor",
  SCHOOL_ADMIN: "School admin",
  SUPER_ADMIN: "Super admin",
};

interface Credentials {
  vendorId: string;
  temporaryPassword: string;
  businessName?: string;
}

function errMsg(err: unknown, fallback = "Failed") {
  return err instanceof Error ? err.message : fallback;
}

function AdminDashboard() {
  const user = useRequireRole("admin");
  const [mfaNeeded, setMfaNeeded] = useState(false);

  // Admins must turn on 2FA before the API lets them do anything else.
  const probe = useQuery({
    queryKey: ["admin-probe", user?.id],
    enabled: !!user,
    retry: false,
    queryFn: async () => {
      try {
        await api(
          user!.apiRole === "SUPER_ADMIN"
            ? "/admin/users?limit=1"
            : `/schools/${user!.schoolId}/students?limit=1`,
        );
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === "MFA_SETUP_REQUIRED") setMfaNeeded(true);
        return false;
      }
    },
  });

  if (!user) return null;
  const isSuper = user.apiRole === "SUPER_ADMIN";

  return (
    <div className="min-h-screen pb-16">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-6">
        <Logo />
        <button
          onClick={async () => {
            await signOut();
            toast.success("Signed out");
          }}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <LogOut className="h-4 w-4 shrink-0" /> <span className="hidden sm:inline">Sign out</span>
        </button>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 sm:space-y-6 sm:px-6">
        <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {isSuper ? "Platform admin" : "School admin"}
              </p>
              <h1 className="text-lg font-semibold">{user.fullName}</h1>
            </div>
          </div>
        </section>

        {mfaNeeded ? (
          <TwoFactorSetup
            onDone={() => {
              setMfaNeeded(false);
              void refreshCache();
              void probe.refetch();
            }}
          />
        ) : probe.isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : isSuper ? (
          <SuperAdminPanels />
        ) : user.schoolId ? (
          <PendingStudents schoolId={user.schoolId} />
        ) : null}
      </main>
    </div>
  );
}

/* ---------------- 2FA setup (required for admins) ---------------- */

function TwoFactorSetup({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      setSetup(await api("/auth/2fa/setup", { method: "POST" }));
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/auth/2fa/enable", { method: "POST", body: { code } });
      toast.success("Two-factor sign-in is on");
      onDone();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-primary/30 bg-card p-4 shadow-card sm:p-6">
      <div className="mb-3 flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Turn on two-factor sign-in</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Admin accounts must use an authenticator app (Google Authenticator, Microsoft Authenticator
        or similar) before they can manage anything.
      </p>
      {!setup ? (
        <button
          onClick={start}
          disabled={busy}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Start setup
        </button>
      ) : (
        <form onSubmit={enable} className="mt-4 space-y-3">
          <div className="inline-block rounded-xl bg-white p-3">
            <QRCodeCanvas value={setup.otpauthUrl} size={180} />
          </div>
          <p className="break-all text-xs text-muted-foreground">
            Or enter this key: <span className="font-mono">{setup.secret}</span>
          </p>
          <input
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="6-digit code"
            className="input-field text-center font-mono tracking-[0.4em]"
          />
          <button
            disabled={busy || code.length !== 6}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Turn on
          </button>
        </form>
      )}
    </section>
  );
}

/* ---------------- Super admin ---------------- */

function SuperAdminPanels() {
  const qc = useQueryClient();
  const [stepUpReq, setStepUpReq] = useState<StepUpRequest | null>(null);
  const [creds, setCreds] = useState<Credentials | null>(null);

  const usersQ = useQuery({ queryKey: ["admin-users"], queryFn: listAllUsers });
  const vendorsQ = useQuery({
    queryKey: ["admin-vendors"],
    queryFn: () => api<Paged<VendorInfo>>("/vendors?limit=100"),
  });
  const payoutsQ = useQuery({
    queryKey: ["admin-payouts"],
    queryFn: () => api<Paged<Payout>>("/payouts?status=REQUESTED&limit=100"),
    refetchInterval: 30_000,
  });

  const users = usersQ.data ?? [];
  const vendors = vendorsQ.data?.items ?? [];
  const payouts = payoutsQ.data?.items ?? [];
  const byRole = (r: AdminUser["role"]) => users.filter((u) => u.role === r).length;
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.businessName ?? "Vendor";

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["admin-users"] });
    void qc.invalidateQueries({ queryKey: ["admin-vendors"] });
    void qc.invalidateQueries({ queryKey: ["admin-payouts"] });
  };

  return (
    <>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Parents" value={byRole("PARENT")} />
        <Stat label="Students" value={byRole("STUDENT")} />
        <Stat label="Vendors" value={byRole("VENDOR")} />
        <Stat label="Payouts waiting" value={payouts.length} />
      </section>

      {creds ? <CredentialsCard creds={creds} onClose={() => setCreds(null)} /> : null}

      <CreateVendor
        onCreate={(input) =>
          setStepUpReq({
            title: "Create vendor account",
            needTotp: true,
            run: async (token) => {
              const r = await api<{ vendorId: string; temporaryPassword: string }>("/vendors", {
                method: "POST",
                body: input,
                stepUpToken: token,
              });
              setCreds({ ...r, businessName: input.businessName });
              toast.success("Vendor created");
              reload();
            },
          })
        }
      />

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Banknote className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Payout requests ({payouts.length})</h2>
        </div>
        <div className="divide-y divide-border">
          {payouts.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {vendorName(p.vendorUserId)} · {formatGhsFromPesewas(p.amount)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {p.reference} · {new Date(p.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    setStepUpReq({
                      title: `Pay ${formatGhsFromPesewas(p.amount)} to ${vendorName(p.vendorUserId)}`,
                      needTotp: true,
                      run: async (token) => {
                        await api(`/payouts/${p.id}/approve`, {
                          method: "POST",
                          stepUpToken: token,
                          idempotencyKey: true,
                        });
                        toast.success("Payout sent to Paystack");
                        reload();
                      },
                    })
                  }
                  className="rounded-full border border-primary/40 px-3 py-1 text-xs text-primary hover:bg-primary/10"
                >
                  Approve
                </button>
                <button
                  onClick={() =>
                    setStepUpReq({
                      title: "Reject payout",
                      needTotp: true,
                      extraLabel: "Reason (the vendor sees this)",
                      run: async (_token, reason) => {
                        await api(`/payouts/${p.id}/reject`, {
                          method: "POST",
                          body: { reason },
                        });
                        toast.success("Payout rejected, money returned to vendor");
                        reload();
                      },
                    })
                  }
                  className="rounded-full border border-destructive/40 px-3 py-1 text-xs text-destructive hover:bg-destructive/10"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
          {payouts.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No payouts waiting.</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Store className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Vendors ({vendors.length})</h2>
        </div>
        <div className="divide-y divide-border">
          {vendors.map((v) => (
            <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{v.businessName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="font-mono">{v.vendorId}</span> · {v.fullName} · Balance{" "}
                  {formatGhsFromPesewas(v.balance)}
                  {v.status === "DISABLED" ? " · Disabled" : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    setStepUpReq({
                      title: `Reset password for ${v.vendorId}`,
                      needTotp: true,
                      run: async (token) => {
                        const r = await api<{ vendorId: string; temporaryPassword: string }>(
                          `/vendors/${v.id}/reset-password`,
                          { method: "POST", stepUpToken: token },
                        );
                        setCreds({ ...r, businessName: v.businessName });
                      },
                    })
                  }
                  className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
                >
                  Reset password
                </button>
                <button
                  onClick={async () => {
                    try {
                      await api(
                        `/vendors/${v.id}/${v.status === "DISABLED" ? "enable" : "disable"}`,
                        {
                          method: "POST",
                        },
                      );
                      reload();
                    } catch (err) {
                      toast.error(errMsg(err));
                    }
                  }}
                  className={`rounded-full border px-3 py-1 text-xs ${
                    v.status === "DISABLED"
                      ? "border-primary/40 text-primary hover:bg-primary/10"
                      : "border-destructive/40 text-destructive hover:bg-destructive/10"
                  }`}
                >
                  {v.status === "DISABLED" ? "Enable" : "Disable"}
                </button>
              </div>
            </div>
          ))}
          {vendors.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No vendors yet.</p>
          )}
        </div>
      </section>

      <PosDevicesAdmin vendors={vendors} askStepUp={setStepUpReq} />

      <OldWebsiteImport askStepUp={setStepUpReq} />

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Users ({users.length})</h2>
        </div>
        <div className="divide-y divide-border">
          {users.map((u) => {
            const suspended = u.status === "DISABLED";
            return (
              <div key={u.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{u.fullName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.email ?? u.vendorId} · {API_ROLE_LABEL[u.role]}
                    {u.role === "STUDENT" && !u.schoolApproved ? " · Awaiting school" : ""}
                    {suspended ? " · Suspended" : ""}
                  </p>
                </div>
                {u.role !== "SUPER_ADMIN" && u.role !== "VENDOR" && (
                  <button
                    onClick={async () => {
                      try {
                        await setUserSuspended(u.id, !suspended);
                        reload();
                        toast.success(suspended ? "User reactivated" : "User suspended");
                      } catch (err) {
                        toast.error(errMsg(err));
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${
                      suspended
                        ? "border-primary/40 text-primary hover:bg-primary/10"
                        : "border-destructive/40 text-destructive hover:bg-destructive/10"
                    }`}
                  >
                    {suspended ? (
                      <ShieldCheck className="h-3 w-3" />
                    ) : (
                      <ShieldOff className="h-3 w-3" />
                    )}
                    {suspended ? "Reactivate" : "Suspend"}
                  </button>
                )}
              </div>
            );
          })}
          {usersQ.isLoading && (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          )}
        </div>
      </section>

      <StepUpDialog request={stepUpReq} onClose={() => setStepUpReq(null)} />
    </>
  );
}

function CredentialsCard({ creds, onClose }: { creds: Credentials; onClose: () => void }) {
  return (
    <section className="rounded-2xl border border-primary/40 bg-primary/5 p-4 shadow-card sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">
          Give these to {creds.businessName ?? "the vendor"} privately
        </h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        This password is shown only once. The vendor must change it when they first sign in.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">Vendor ID</div>
          <div className="font-mono text-lg font-bold">{creds.vendorId}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-xs text-muted-foreground">One-time password</div>
          <div className="font-mono text-lg font-bold">{creds.temporaryPassword}</div>
        </div>
      </div>
      <button onClick={onClose} className="mt-4 text-xs text-primary">
        I have given these to the vendor
      </button>
    </section>
  );
}

interface VendorInput {
  fullName: string;
  businessName: string;
  location?: string;
  phone?: string;
  payoutPhone?: string;
  payoutProvider?: "MTN" | "VOD" | "ATL";
  cashOutEnabled: boolean;
}

function CreateVendor({ onCreate }: { onCreate: (v: VendorInput) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    fullName: "",
    businessName: "",
    location: "",
    phone: "",
    payoutPhone: "",
    payoutProvider: "MTN" as "MTN" | "VOD" | "ATL",
    cashOutEnabled: true,
  });
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onCreate({
      fullName: f.fullName.trim(),
      businessName: f.businessName.trim(),
      location: f.location.trim() || undefined,
      phone: f.phone.trim() || undefined,
      payoutPhone: f.payoutPhone.trim() || undefined,
      payoutProvider: f.payoutPhone.trim() ? f.payoutProvider : undefined,
      cashOutEnabled: f.cashOutEnabled,
    });
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2">
        <Plus className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Create vendor account</h2>
      </button>
      {open ? (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Owner's full name">
            <input
              required
              value={f.fullName}
              onChange={(e) => set({ fullName: e.target.value })}
              className="input-field"
            />
          </Field>
          <Field label="Business name">
            <input
              required
              value={f.businessName}
              onChange={(e) => set({ businessName: e.target.value })}
              className="input-field"
            />
          </Field>
          <Field label="Location (optional)">
            <input
              value={f.location}
              onChange={(e) => set({ location: e.target.value })}
              className="input-field"
            />
          </Field>
          <Field label="Contact phone (optional)">
            <input
              value={f.phone}
              onChange={(e) => set({ phone: e.target.value })}
              placeholder="+233…"
              className="input-field"
            />
          </Field>
          <Field label="Payout MoMo number (optional)">
            <input
              value={f.payoutPhone}
              onChange={(e) => set({ payoutPhone: e.target.value })}
              placeholder="+233…"
              className="input-field"
            />
          </Field>
          <Field label="Payout network">
            <select
              value={f.payoutProvider}
              onChange={(e) => set({ payoutProvider: e.target.value as "MTN" | "VOD" | "ATL" })}
              className="input-field"
            >
              <option value="MTN">MTN MoMo</option>
              <option value="VOD">Telecel Cash</option>
              <option value="ATL">AirtelTigo Money</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={f.cashOutEnabled}
              onChange={(e) => set({ cashOutEnabled: e.target.checked })}
            />
            Can give students cash (cash-out)
          </label>
          <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow sm:col-span-2">
            Create vendor
          </button>
        </form>
      ) : null}
    </section>
  );
}

/* ---------------- School admin ---------------- */

interface SchoolStudent {
  id: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  approved: boolean;
  createdAt: string;
}

function PendingStudents({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["school-pending", schoolId],
    queryFn: () =>
      api<Paged<SchoolStudent>>(`/schools/${schoolId}/students?approval=pending&limit=100`),
  });
  const items = q.data?.items ?? [];

  async function decide(id: string, approve: boolean) {
    try {
      await api(`/schools/${schoolId}/students/${id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
      });
      toast.success(approve ? "Student approved" : "Sign-up rejected");
      void qc.invalidateQueries({ queryKey: ["school-pending", schoolId] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <GraduationCap className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Students waiting for approval ({items.length})</h2>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Approve only people you know are students of your school. Rejected sign-ups are disabled.
      </p>
      <div className="divide-y divide-border">
        {items.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">{s.fullName}</p>
              <p className="text-xs text-muted-foreground">
                {s.email} {s.emailVerified ? "" : "· email not verified"}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => decide(s.id, true)}
                className="rounded-full border border-primary/40 px-3 py-1 text-xs text-primary hover:bg-primary/10"
              >
                Approve
              </button>
              <button
                onClick={() => decide(s.id, false)}
                className="rounded-full border border-destructive/40 px-3 py-1 text-xs text-destructive hover:bg-destructive/10"
              >
                Reject
              </button>
            </div>
          </div>
        ))}
        {items.length === 0 && !q.isLoading && (
          <p className="py-6 text-center text-sm text-muted-foreground">Nobody waiting.</p>
        )}
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
    </div>
  );
}
