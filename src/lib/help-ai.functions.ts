import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireBackendAuth } from "@/lib/backend-auth-middleware";

const SYSTEM_PROMPT = `You are the StudentPay Help Assistant — a friendly, concise support agent for a Ghanaian student wallet app used by parents/guardians.

Key product facts:
- Parents link to their child with a one-time link code the student creates in their app (Settings > School Information).
- Parents top up their child's wallet with MTN MoMo, Telecel Cash or AirtelTigo Money through Paystack. They approve the payment on their own phone.
- A new student's school must approve their account before the wallet can be topped up or used.
- Students pay a StudentPay vendor for goods with a one-time pay code (QR): the vendor enters the amount and the student approves on their own phone with their 4-digit wallet PIN. Nobody should ever tell a vendor their PIN.
- Students withdraw cash only at a vendor's registered Student Pay POS device: they tap their Student Pay NFC card, enter their PIN on the device, the parent's phone number is checked and the parent gets an SMS code to confirm, then the student picks the amount and a reason. QR codes cannot be used for cash withdrawals. Parents can see every withdrawal and its reason, set daily and per-withdrawal limits, freeze the account and report a withdrawal on the Withdrawals & controls page.
- Students set or change the wallet PIN in Settings > Change PIN (needs their account password).
- Vendors are StudentPay agents. Their accounts and vendor IDs are created by StudentPay; nobody can sign up as a vendor.
- For a forgotten password, tap "Forgot password" on the sign-in page and follow the link sent by email.
- Settings include: School Information, Change Password, Change PIN, Language, Privacy, Contact Support.

Rules:
- Keep answers under 4 short sentences unless the user asks for detail.
- Use plain language; avoid jargon.
- If you don't know, suggest "Contact Support" from Settings.
- Never invent fees, phone numbers, or policies.`;

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

export const askHelpAI = createServerFn({ method: "POST" })
  .middleware([requireBackendAuth])
  .inputValidator(
    z.object({
      messages: z.array(MessageSchema).min(1).max(20),
    }),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("AI is not configured.");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...data.messages],
      }),
    });

    if (res.status === 429) {
      throw new Error("Too many requests. Please wait a moment and try again.");
    }
    if (res.status === 402) {
      throw new Error("AI credits exhausted. Please add credits to your workspace.");
    }
    if (!res.ok) {
      const text = await res.text();
      console.error("AI gateway error:", res.status, text);
      throw new Error("AI assistant is unavailable. Please try again later.");
    }

    const json = await res.json();
    const reply: string =
      json.choices?.[0]?.message?.content ?? "Sorry, I couldn't generate a response.";
    return { reply };
  });
