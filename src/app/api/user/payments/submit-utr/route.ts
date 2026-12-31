import { NextResponse } from "next/server";
import { getUserSession } from "@backend/auth/user-auth";
import { manualPaymentSchema } from "@backend/utils/validators";
import { checkRateLimit, getClientIp } from "@backend/utils/rate-limit";
import { PaymentError, submitManualPayment } from "@backend/services/payments";
import { MAX_PROOF_BYTES, SUBMITTED_MESSAGE } from "@backend/services/payment-state";

const fail = (message: string, status: number, errors?: Record<string, string[] | undefined>) =>
  NextResponse.json({ success: false, message, errors }, { status });

/** Manual UPI confirmation. This route can only ever produce a PENDING payment. */
export async function POST(request: Request) {
  const session = await getUserSession();
  if (!session) return fail("Author authentication required.", 401);

  for (const [key, maxRequests] of [
    [`payment-submit:user:${session.sub}`, 10],
    [`payment-submit:ip:${getClientIp(request)}`, 30],
  ] as const) {
    const limit = checkRateLimit({ key, maxRequests, windowMs: 10 * 60 * 1000 });
    if (!limit.allowed) {
      return fail(`Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.`, 429);
    }
  }

  // Reject oversized bodies before buffering them (allowance for the text fields).
  if (Number(request.headers.get("content-length") || 0) > MAX_PROOF_BYTES + 100_000) {
    return fail("Screenshot must be at most 5 MB.", 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Invalid form submission.", 400);
  }

  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = manualPaymentSchema.safeParse(
    Object.fromEntries(Object.keys(manualPaymentSchema.shape).map((k) => [k, text(k)]))
  );
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message || "Check the payment details.",
      400,
      parsed.error.flatten().fieldErrors
    );
  }

  const file = form.get("screenshot");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Upload your payment screenshot.", 400);
  }
  if (file.size > MAX_PROOF_BYTES) return fail("Screenshot must be at most 5 MB.", 413);

  try {
    const { declaration: _declaration, ...data } = parsed.data;
    await submitManualPayment({
      ...data,
      authorId: session.sub,
      authorEmail: session.email,
      proof: {
        buffer: Buffer.from(await file.arrayBuffer()),
        name: file.name,
        mime: file.type,
      },
    });
    return NextResponse.json({ success: true, message: SUBMITTED_MESSAGE });
  } catch (error) {
    if (error instanceof PaymentError) return fail(error.message, error.status);
    console.error("POST /api/user/payments/submit-utr error:", error);
    return fail("Your payment details could not be saved. Please try again.", 500);
  }
}
