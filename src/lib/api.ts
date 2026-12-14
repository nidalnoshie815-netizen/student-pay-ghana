// Client for the Studentpay backend API (NestJS, repo nidalnoshie815-netizen/studentpay-).
//
// Security rules followed here:
// - The access token (15 min) lives ONLY in memory, never in localStorage, so a script
//   injected into the page cannot read a long-lived credential from storage.
// - The refresh token is an HttpOnly cookie set by the API; JavaScript never sees it.
//   We send `credentials: "include"` so the browser attaches it to /auth/refresh.
// - Money-moving requests carry an Idempotency-Key so a retry can never charge twice.
// - The website never decides whether a payment worked: it always asks the API.

export const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)
    ?.replace(/\/+$/, "")
    // Accept the address with or without the /api/v1 suffix.
    .replace(/\/api\/v1$/, "") ?? "";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function hasAccessToken() {
  return !!accessToken;
}

/** Current access token (memory only). Used to authenticate this site's own server functions. */
export function getAccessToken() {
  return accessToken;
}

/** Amounts in the API are pesewas (whole numbers). The website shows GHS. */
export const toPesewas = (ghs: number) => Math.round(ghs * 100);
export const toGhs = (pesewas: number) => pesewas / 100;

export function newIdempotencyKey() {
  return `web-${crypto.randomUUID()}`;
}

function url(path: string) {
  if (!API_URL) {
    throw new ApiError(
      0,
      "API_NOT_CONFIGURED",
      "The Studentpay server address is not set (VITE_API_URL). Please contact support.",
    );
  }
  return `${API_URL}/api/v1${path}`;
}

async function parse(res: Response) {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function toError(status: number, body: unknown): ApiError {
  const err = (body as { error?: { code?: string; message?: string; details?: unknown } } | null)
    ?.error;
  return new ApiError(
    status,
    err?.code ?? "REQUEST_FAILED",
    err?.message ?? (status >= 500 ? "Server problem. Please try again." : "Request failed"),
    err?.details,
  );
}

/** Uses the HttpOnly refresh cookie to get a new access token. Only one refresh runs at a time. */
export async function refreshSession(): Promise<boolean> {
  if (!API_URL) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(url("/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) {
        accessToken = null;
        return false;
      }
      const body = (await parse(res)) as { accessToken: string };
      accessToken = body.accessToken;
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 0);
    }
  })();
  return refreshing;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Adds an Idempotency-Key header. Pass a key to reuse it on a manual retry. */
  idempotencyKey?: string | true;
  stepUpToken?: string;
  /** Public routes (login, register...) skip the access token. */
  anonymous?: boolean;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.idempotencyKey) {
    headers["Idempotency-Key"] =
      opts.idempotencyKey === true ? newIdempotencyKey() : opts.idempotencyKey;
  }
  if (opts.stepUpToken) headers["X-Step-Up-Token"] = opts.stepUpToken;

  const send = () => {
    const h = { ...headers };
    if (!opts.anonymous && accessToken) h.Authorization = `Bearer ${accessToken}`;
    return fetch(url(path), {
      method: opts.method ?? "GET",
      headers: h,
      credentials: "include",
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  };

  let res: Response;
  try {
    if (!opts.anonymous && !accessToken) await refreshSession();
    res = await send();
    if (res.status === 401 && !opts.anonymous && (await refreshSession())) {
      res = await send();
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Can't reach Studentpay. Check your internet and try again.",
    );
  }
  const body = await parse(res);
  if (!res.ok) {
    const err = toError(res.status, body);
    if (res.status === 401 && !opts.anonymous) {
      accessToken = null;
      window.dispatchEvent(new Event("studentpay:logged-out"));
    }
    throw err;
  }
  return body as T;
}

// ------------------------------------------------------------------ types

export type ApiRole = "STUDENT" | "PARENT" | "SCHOOL_ADMIN" | "SUPER_ADMIN" | "VENDOR";

export interface Me {
  id: string;
  email: string | null;
  vendorId: string | null;
  fullName: string;
  role: ApiRole;
  schoolId: string | null;
  phone: string | null;
  /** The phone number was confirmed with an SMS code (needed for SMS alerts). */
  phoneVerified?: boolean;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  schoolApproved: boolean;
  hasWalletPin: boolean;
  vendor: { businessName: string; location: string | null; cashOutEnabled: boolean } | null;
  createdAt: string;
}

export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
}

export interface WalletBalance {
  studentId: string;
  balance: number;
  currency: string;
}

export interface LedgerItem {
  id: string;
  type:
    | "TOPUP"
    | "PAYMENT"
    | "TRANSFER"
    | "REFUND"
    | "REVERSAL"
    | "VENDOR_SALE"
    | "CASH_OUT"
    | "PAYOUT";
  amount: number;
  balanceAfter: number;
  description: string | null;
  createdAt: string;
}

export interface TopUp {
  id: string;
  reference: string;
  studentId: string;
  amount: number;
  reversedAmount: number;
  status: "PENDING" | "SUCCESS" | "FAILED" | "REVERSED";
  channel: string | null;
  paidAt: string | null;
  createdAt: string;
  authorizationUrl?: string;
}

export type ChargeStatus =
  "PENDING" | "APPROVED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "REVERSED";

export interface VendorCharge {
  id: string;
  kind: "PURCHASE" | "CASH_OUT";
  amount: number;
  description: string | null;
  status: ChargeStatus;
  declineReason: string | null;
  vendorBusinessName: string | null;
  studentFirstName: string | null;
  expiresAt: string;
  decidedAt: string | null;
  createdAt: string;
  reference: string;
}

export interface VendorInfo {
  id: string;
  vendorId: string;
  fullName: string;
  businessName: string;
  location: string | null;
  status: "ACTIVE" | "DISABLED" | "DELETED";
  cashOutEnabled: boolean;
  payout: { provider: "MTN" | "VOD" | "ATL"; phoneLast4: string } | null;
  balance: number;
  pendingPayouts: number;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface Payout {
  id: string;
  reference: string;
  vendorUserId: string;
  amount: number;
  status: "REQUESTED" | "PROCESSING" | "PAID" | "FAILED" | "REJECTED";
  failureReason: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface Child {
  linkId: string;
  id: string;
  fullName: string;
  schoolId: string | null;
  schoolName?: string | null;
}

/** Re-confirms identity before a sensitive action. Returns a one-time X-Step-Up-Token. */
export async function stepUp(input: { password?: string; totpCode?: string }) {
  const r = await api<{ stepUpToken: string }>("/auth/step-up", { method: "POST", body: input });
  return r.stepUpToken;
}

export function formatGhsFromPesewas(pesewas: number) {
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2,
  }).format(pesewas / 100);
}

/** Human labels for ledger entry types. */
export const LEDGER_LABEL: Record<LedgerItem["type"], string> = {
  TOPUP: "Wallet top-up",
  PAYMENT: "Payment",
  TRANSFER: "Transfer",
  REFUND: "Refund",
  REVERSAL: "Reversal",
  VENDOR_SALE: "Vendor payment",
  CASH_OUT: "Cash withdrawal",
  PAYOUT: "Payout",
};

// ------------------------------------------------- Student Pay POS (NFC cash withdrawals)

export type WithdrawalReason =
  "FOOD" | "TRANSPORT" | "BOOKS" | "SCHOOL_SUPPLIES" | "PERSONAL" | "OTHER";

/** A child's cash withdrawal, as a parent sees it. */
export interface ChildWithdrawal {
  id: string;
  reference: string;
  transactionId: string | null;
  amount: number;
  currency: string;
  status: "APPROVED" | "REVERSED";
  reason: WithdrawalReason | null;
  reasonLabel: string | null;
  reasonNote: string | null;
  vendorBusinessName: string | null;
  deviceName: string | null;
  channel: "POS_NFC" | "PAY_CODE";
  reported: boolean;
  createdAt: string;
}

export interface WithdrawalLimits {
  dailyLimit: number | null;
  perWithdrawalLimit: number | null;
  alwaysRequireOtp: boolean;
}

export interface WithdrawalControls {
  /** What this parent set. */
  mine: WithdrawalLimits;
  /** What applies, after combining every parent's limits (the strictest wins). */
  effective: WithdrawalLimits;
  system: {
    maxPerWithdrawal: number;
    maxPerDay: number;
    otpMode: "ALWAYS" | "ABOVE_THRESHOLD";
    otpThreshold: number;
  };
  frozen: { since: string; reason: string | null } | null;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  read: boolean;
  createdAt: string;
}

export type PosDeviceStatus = "PENDING_APPROVAL" | "ACTIVE" | "INACTIVE" | "REVOKED";

export interface PosDevice {
  id: string;
  name: string;
  serialNumber: string | null;
  location: string | null;
  status: PosDeviceStatus;
  statusLabel: string;
  vendor: { id: string; vendorId: string | null; businessName: string | null } | null;
  deviceModel: string | null;
  enrolled: boolean;
  enrolledAt: string | null;
  enrolmentCodeExpiresAt: string | null;
  approvedAt: string | null;
  blockedReason: string | null;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface PosWithdrawalReceipt {
  id: string;
  reference: string;
  status: "OPEN" | "APPROVED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  declineReason: string | null;
  amount: number | null;
  reasonLabel: string | null;
  reasonNote: string | null;
  student: { fullName: string; reference: string; schoolName: string | null };
  cardLast4: string;
  vendor: { vendorId: string | null; businessName: string | null };
  device: { id: string; name: string };
  createdAt: string;
  decidedAt: string | null;
}
