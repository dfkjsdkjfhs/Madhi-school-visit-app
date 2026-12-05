"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/photos/upload";

/** Builds (first time) and downloads the ZIP: report PDF + original photos. */
export function DownloadReportButton({ visitId, size = "default", className }: { visitId: string; size?: "default" | "sm" | "lg"; className?: string }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const { url } = await apiJson<{ url: string }>(`/api/visits/${visitId}/report?format=json`);
      window.location.assign(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not prepare the report");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button onClick={download} disabled={busy} size={size} className={className}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      {busy ? "Preparing report…" : "Download report"}
    </Button>
  );
}
