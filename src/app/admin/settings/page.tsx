import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { prisma } from "@backend/utils/prisma";
import { requirePagePermission } from "@backend/auth/rbac";
import { getUpiConfig } from "@backend/services/upi";
import { getR2Config, getS3Client } from "@backend/integrations/storage";
import { SettingsManagerClient } from "@frontend/components/admin/SettingsManagerClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requirePagePermission("SETTINGS_MANAGE");

  let database: "ok" | "error" = "error";
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = "ok";
  } catch {
    database = "error";
  }

  let r2: "configured" | "unconfigured" | "error" = "unconfigured";
  const s3 = getS3Client();
  const { privateBucket, publicBucket } = getR2Config();
  if (s3 && (privateBucket || publicBucket)) {
    try {
      await s3.send(
        new HeadBucketCommand({ Bucket: privateBucket || publicBucket })
      );
      r2 = "configured";
    } catch {
      r2 = "error";
    }
  }

  const rows = await prisma.journalSetting.findMany({
    orderBy: { key: "asc" },
  });
  // Offer the UPI fields even before they have ever been saved.
  const settings = [
    ...[
      ["upi_id", "Official UPI ID shown to eligible authors (empty = use UPI_ID env)"],
      ["upi_payee_name", "UPI payee name (empty = use UPI_PAYEE_NAME env)"],
    ].map(([key, description]) => ({
      id: key,
      key,
      value: rows.find((r) => r.key === key)?.value ?? "",
      description,
    })),
    ...rows.filter((r) => r.key !== "upi_id" && r.key !== "upi_payee_name"),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-serif font-bold text-navy">
          System Settings &amp; Provider Health
        </h1>
        <p className="text-sm text-slate-600">
          Manage journal metadata settings and inspect live infrastructure
          connectivity.
        </p>
      </div>

      <SettingsManagerClient
        settings={settings}
        health={{
          database,
          r2,
          resend: process.env.RESEND_API_KEY ? "configured" : "unconfigured",
          upi: (await getUpiConfig()) ? "configured" : "unconfigured",
        }}
      />
    </div>
  );
}
