"use client";
import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/photos/upload";

export function EditVisitButton({
  visitId,
  udise,
  term,
}: {
  visitId: string;
  udise: string;
  term: number;
}) {
  const [busy, setBusy] = useState(false);

  async function reopen() {
    setBusy(true);
    try {
      await apiJson(`/api/visits/${visitId}/reopen`, { method: "POST" });
      window.location.assign(`/schools/${udise}?term=${term}&step=1`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reopen visit for editing");
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" className="h-11" onClick={reopen} disabled={busy}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Pencil className="size-4" aria-hidden />}
      {busy ? "Opening…" : "Edit report"}
    </Button>
  );
}
