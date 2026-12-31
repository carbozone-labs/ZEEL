import { NextResponse } from "next/server";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import { readPrivateFile } from "@backend/integrations/storage";

const notFound = () =>
  NextResponse.json({ success: false, message: "Screenshot not found." }, { status: 404 });

/** Streams the proof through the app: no public or signed URL is ever handed out. */
export async function GET(
  request: Request,
  context: { params: Promise<{ paymentId: string }> }
) {
  const auth = await requirePermission("FINANCE_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { paymentId } = await context.params;
  const { searchParams } = new URL(request.url);
  const attemptId = searchParams.get("attempt");

  // The key always comes from the database, never from the request.
  const record = attemptId
    ? await prisma.submissionPaymentAttempt.findFirst({
        where: { id: attemptId, paymentId },
        select: { screenshotKey: true },
      })
    : await prisma.submissionPayment
        .findUnique({ where: { id: paymentId }, select: { paymentScreenshotKey: true } })
        .then((p) => p && { screenshotKey: p.paymentScreenshotKey });
  const key = record?.screenshotKey;
  if (!key) return notFound();

  try {
    const bytes = await readPrivateFile(key);
    const isPng = key.endsWith(".png");
    const disposition = searchParams.get("download") ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": isPng ? "image/png" : "image/jpeg",
        "Content-Disposition": `${disposition}; filename="payment-proof-${paymentId.slice(0, 8)}.${isPng ? "png" : "jpg"}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("GET payment screenshot error:", error);
    return notFound();
  }
}
