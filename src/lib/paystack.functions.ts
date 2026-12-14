// Paystack is now handled only by the Studentpay backend (POST /topups and its webhook),
// which credits the real wallet ledger. This site must not hold PAYSTACK_SECRET_KEY.
// These functions are kept so old imports still compile, but they refuse to run.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const MOVED =
  "Payments now go through the StudentPay backend. Use POST /topups from src/lib/api.ts.";

export const initializePaystack = createServerFn({ method: "POST" })
  .inputValidator(z.unknown())
  .handler(
    async (): Promise<{ authorization_url: string; access_code: string; reference: string }> => {
      throw new Error(MOVED);
    },
  );

export const verifyPaystack = createServerFn({ method: "POST" })
  .inputValidator(z.unknown())
  .handler(async (): Promise<never> => {
    throw new Error(MOVED);
  });
