"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function EmailResendButton({
  emailLogId,
  disabled,
}: {
  emailLogId: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleResend() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/emails/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailLogId }),
    });
    const data = await res.json();
    setBusy(false);
    setMsg(data.message || (data.success ? "Sent" : "Failed"));
    router.refresh();
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={busy || disabled}
        onClick={handleResend}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-semibold disabled:opacity-50"
      >
        <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} />
        <span>{busy ? "Sending..." : "Resend"}</span>
      </button>
      {msg && <span className="text-[10px] text-slate-600">{msg}</span>}
    </div>
  );
}
