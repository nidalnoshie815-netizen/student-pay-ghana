import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, CheckCircle2, KeyRound, Plus, Power, Smartphone, ArrowLeftRight } from "lucide-react";
import {
  api,
  formatGhsFromPesewas,
  type Paged,
  type PosDevice,
  type PosWithdrawalReceipt,
  type VendorInfo,
} from "@/lib/api";
import type { StepUpRequest } from "@/components/StepUpDialog";

interface EnrolmentCode {
  deviceName: string;
  code: string;
  expiresAt: string;
}

const STATUS_STYLE: Record<PosDevice["status"], string> = {
  PENDING_APPROVAL: "bg-warning/15 text-warning",
  ACTIVE: "bg-primary/15 text-primary",
  INACTIVE: "bg-muted text-muted-foreground",
  REVOKED: "bg-destructive/15 text-destructive",
};

function errMsg(err: unknown) {
  return err instanceof Error ? err.message : "Failed";
}

/**
 * Super admin: Student Pay POS devices. Register a device for a vendor (gives a one-time
 * enrolment code to type into the app), approve it once it has enrolled, reassign, deactivate,
 * reactivate or block it, and see recent POS withdrawals.
 */
export function PosDevicesAdmin({
  vendors,
  askStepUp,
}: {
  vendors: VendorInfo[];
  askStepUp: (r: StepUpRequest) => void;
}) {
  const qc = useQueryClient();
  const devicesQ = useQuery({
    queryKey: ["admin-pos-devices"],
    queryFn: () => api<Paged<PosDevice>>("/admin/pos/devices?limit=100"),
    refetchInterval: 30_000,
  });
  const withdrawalsQ = useQuery({
    queryKey: ["admin-pos-withdrawals"],
    queryFn: () => api<Paged<PosWithdrawalReceipt>>("/admin/pos/withdrawals?limit=20"),
    refetchInterval: 30_000,
  });
  const [code, setCode] = useState<EnrolmentCode | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const devices = devicesQ.data?.items ?? [];
  const withdrawals = withdrawalsQ.data?.items ?? [];
  const cashVendors = vendors.filter((v) => v.status === "ACTIVE");

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["admin-pos-devices"] });
    void qc.invalidateQueries({ queryKey: ["admin-pos-withdrawals"] });
  };

  const showCode = (
    deviceName: string,
    r: { enrolmentCode: string; enrolmentCodeExpiresAt: string },
  ) => setCode({ deviceName, code: r.enrolmentCode, expiresAt: r.enrolmentCodeExpiresAt });

  async function deactivate(d: PosDevice) {
    try {
      await api(`/admin/pos/devices/${d.id}/deactivate`, { method: "POST", body: {} });
      toast.success(`${d.name} deactivated`);
      reload();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <>
      {code ? (
        <section className="rounded-2xl border border-primary/40 bg-primary/5 p-4 shadow-card sm:p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" />
            <h2 className="font-semibold">Enrolment code for {code.deviceName}</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Type this into the Student Pay POS app on the device after the vendor logs in. It works
            once, until {new Date(code.expiresAt).toLocaleTimeString()}, and is not shown again.
            Then approve the device here.
          </p>
          <div className="mt-3 inline-block rounded-xl border border-border bg-card px-4 py-3 font-mono text-2xl font-bold tracking-[0.3em]">
            {code.code}
          </div>
          <div>
            <button onClick={() => setCode(null)} className="mt-3 text-xs text-primary">
              Done
            </button>
          </div>
        </section>
      ) : null}

      <RegisterDevice
        vendors={cashVendors}
        onRegister={(input) =>
          askStepUp({
            title: "Register POS device",
            needTotp: true,
            run: async (token) => {
              const r = await api<{
                device: PosDevice;
                enrolmentCode: string;
                enrolmentCodeExpiresAt: string;
              }>("/admin/pos/devices", { method: "POST", body: input, stepUpToken: token });
              showCode(r.device.name, r);
              toast.success("Device registered");
              reload();
            },
          })
        }
      />

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">POS devices ({devices.length})</h2>
        </div>
        <div className="divide-y divide-border">
          {devices.map((d) => (
            <div key={d.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {d.name}{" "}
                    <span
                      className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${STATUS_STYLE[d.status]}`}
                    >
                      {d.statusLabel}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {d.vendor?.businessName ?? "No vendor"}
                    {d.vendor?.vendorId ? ` (${d.vendor.vendorId})` : ""}
                    {d.serialNumber ? ` · S/N ${d.serialNumber}` : ""}
                    {d.deviceModel ? ` · ${d.deviceModel}` : ""}
                    {d.location ? ` · ${d.location}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {d.enrolled ? "App enrolled" : "Waiting for the app to enrol"}
                    {d.lastSeenAt ? ` · last seen ${new Date(d.lastSeenAt).toLocaleString()}` : ""}
                    {d.blockedReason ? ` · ${d.blockedReason}` : ""}
                  </p>
                </div>
                {d.status !== "REVOKED" && (
                  <div className="flex flex-wrap gap-2">
                    {d.status === "PENDING_APPROVAL" && d.enrolled && (
                      <ActionBtn
                        tone="primary"
                        icon={<CheckCircle2 className="h-3 w-3" />}
                        onClick={() =>
                          askStepUp({
                            title: `Approve ${d.name}`,
                            needTotp: true,
                            run: async (token) => {
                              await api(`/admin/pos/devices/${d.id}/approve`, {
                                method: "POST",
                                stepUpToken: token,
                              });
                              toast.success("Device approved");
                              reload();
                            },
                          })
                        }
                      >
                        Approve
                      </ActionBtn>
                    )}
                    {d.status === "ACTIVE" && (
                      <ActionBtn icon={<Power className="h-3 w-3" />} onClick={() => deactivate(d)}>
                        Deactivate
                      </ActionBtn>
                    )}
                    {d.status === "INACTIVE" && (
                      <ActionBtn
                        tone="primary"
                        icon={<Power className="h-3 w-3" />}
                        onClick={() =>
                          askStepUp({
                            title: `Reactivate ${d.name}`,
                            needTotp: true,
                            run: async (token) => {
                              await api(`/admin/pos/devices/${d.id}/reactivate`, {
                                method: "POST",
                                stepUpToken: token,
                              });
                              toast.success("Device reactivated");
                              reload();
                            },
                          })
                        }
                      >
                        Reactivate
                      </ActionBtn>
                    )}
                    <ActionBtn
                      icon={<KeyRound className="h-3 w-3" />}
                      onClick={() =>
                        askStepUp({
                          title: `New enrolment code for ${d.name}`,
                          needTotp: true,
                          run: async (token) => {
                            const r = await api<{
                              enrolmentCode: string;
                              enrolmentCodeExpiresAt: string;
                            }>(`/admin/pos/devices/${d.id}/enrolment-code`, {
                              method: "POST",
                              stepUpToken: token,
                            });
                            showCode(d.name, r);
                            reload();
                          },
                        })
                      }
                    >
                      New code
                    </ActionBtn>
                    <ActionBtn
                      icon={<ArrowLeftRight className="h-3 w-3" />}
                      onClick={() => setAssigning(assigning === d.id ? null : d.id)}
                    >
                      Assign
                    </ActionBtn>
                    <ActionBtn
                      tone="danger"
                      icon={<Ban className="h-3 w-3" />}
                      onClick={() =>
                        askStepUp({
                          title: `Block ${d.name} permanently`,
                          needTotp: true,
                          extraLabel: "Reason (for example: device lost or stolen)",
                          run: async (_token, reason) => {
                            await api(`/admin/pos/devices/${d.id}/block`, {
                              method: "POST",
                              body: { reason },
                            });
                            toast.success("Device blocked");
                            reload();
                          },
                        })
                      }
                    >
                      Block
                    </ActionBtn>
                  </div>
                )}
              </div>
              {assigning === d.id && (
                <div className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-background/40 p-3 sm:flex-row sm:items-center">
                  <span className="text-xs text-muted-foreground">
                    Move to another vendor. The device must enrol and be approved again.
                  </span>
                  <select
                    className="input-field sm:max-w-xs"
                    defaultValue=""
                    onChange={(e) => {
                      const vendorUserId = e.target.value;
                      if (!vendorUserId) return;
                      askStepUp({
                        title: `Assign ${d.name}`,
                        needTotp: true,
                        run: async (token) => {
                          const r = await api<{
                            enrolmentCode?: string;
                            enrolmentCodeExpiresAt?: string;
                          }>(`/admin/pos/devices/${d.id}/vendor`, {
                            method: "PUT",
                            body: { vendorUserId },
                            stepUpToken: token,
                          });
                          if (r?.enrolmentCode && r.enrolmentCodeExpiresAt) {
                            showCode(d.name, {
                              enrolmentCode: r.enrolmentCode,
                              enrolmentCodeExpiresAt: r.enrolmentCodeExpiresAt,
                            });
                          }
                          setAssigning(null);
                          toast.success("Device reassigned");
                          reload();
                        },
                      });
                    }}
                  >
                    <option value="">Choose vendor…</option>
                    {cashVendors
                      .filter((v) => v.id !== d.vendor?.id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.businessName} ({v.vendorId})
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          ))}
          {devices.length === 0 && !devicesQ.isLoading && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No POS devices yet. Register one above.
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-primary" />
          <h2 className="font-semibold">Recent POS withdrawals</h2>
        </div>
        <div className="divide-y divide-border">
          {withdrawals.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {w.student.fullName} · {w.amount !== null ? formatGhsFromPesewas(w.amount) : "—"}
                  {w.reasonLabel ? ` · ${w.reasonLabel}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {w.vendor.businessName ?? "Vendor"} · {w.device.name} · card ••••{w.cardLast4} ·{" "}
                  {new Date(w.decidedAt ?? w.createdAt).toLocaleString()} · {w.reference}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  w.status === "APPROVED"
                    ? "bg-primary/15 text-primary"
                    : w.status === "OPEN"
                      ? "bg-warning/15 text-warning"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {w.status === "DECLINED" && w.declineReason
                  ? `Declined: ${w.declineReason}`
                  : w.status.toLowerCase()}
              </span>
            </div>
          ))}
          {withdrawals.length === 0 && !withdrawalsQ.isLoading && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No POS withdrawals yet.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

function ActionBtn({
  children,
  icon,
  onClick,
  tone,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: "primary" | "danger";
}) {
  const cls =
    tone === "primary"
      ? "border-primary/40 text-primary hover:bg-primary/10"
      : tone === "danger"
        ? "border-destructive/40 text-destructive hover:bg-destructive/10"
        : "border-border text-muted-foreground hover:bg-muted";
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${cls}`}
    >
      {icon}
      {children}
    </button>
  );
}

interface DeviceInput {
  vendorUserId: string;
  name: string;
  serialNumber?: string;
  location?: string;
}

function RegisterDevice({
  vendors,
  onRegister,
}: {
  vendors: VendorInfo[];
  onRegister: (d: DeviceInput) => void;
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ vendorUserId: "", name: "", serialNumber: "", location: "" });
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const clean = (v: string) => v.replace(/[<>]/g, "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.vendorUserId) return toast.error("Choose a vendor");
    onRegister({
      vendorUserId: f.vendorUserId,
      name: f.name.trim(),
      serialNumber: f.serialNumber.trim() || undefined,
      location: f.location.trim() || undefined,
    });
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2">
        <Plus className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Register POS device</h2>
      </button>
      {open ? (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Vendor</span>
            <select
              required
              value={f.vendorUserId}
              onChange={(e) => set({ vendorUserId: e.target.value })}
              className="input-field"
            >
              <option value="">Choose vendor…</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.businessName} ({v.vendorId}){v.cashOutEnabled ? "" : " · cash-out off"}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Device name
            </span>
            <input
              required
              maxLength={100}
              value={f.name}
              onChange={(e) => set({ name: clean(e.target.value) })}
              placeholder="e.g. Canteen POS 1"
              className="input-field"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Serial number (optional)
            </span>
            <input
              maxLength={100}
              value={f.serialNumber}
              onChange={(e) => set({ serialNumber: clean(e.target.value) })}
              className="input-field"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Location (optional)
            </span>
            <input
              maxLength={200}
              value={f.location}
              onChange={(e) => set({ location: clean(e.target.value) })}
              className="input-field"
            />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            The vendor must have cash withdrawals turned on to use the device for withdrawals.
          </p>
          <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow sm:col-span-2">
            Register and get enrolment code
          </button>
        </form>
      ) : null}
    </section>
  );
}
