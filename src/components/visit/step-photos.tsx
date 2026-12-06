"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Camera, CheckCircle2, ImageIcon, Loader2, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, inferContentType } from "@/lib/photos/rules";
import { compressPhoto } from "@/lib/photos/compress";
import { localPhotos } from "@/lib/photos/local-store";
import { apiJson, putToSignedUrl } from "@/lib/photos/upload";
import { cn } from "@/lib/utils";
import type { ServerPhoto } from "./types";

type Status = "queued" | "uploading" | "verifying" | "failed" | "uploaded";
type LocalItem = {
  id: string;
  name: string;
  size: number;
  type: string;
  status: Status;
  progress: number;
  error?: string;
  previewUrl: string | null;
};
type DisplayItem = {
  id: string;
  name: string;
  status: Status | "orphaned";
  progress: number;
  error?: string;
  previewUrl: string | null;
};

const MAX_PARALLEL = 3;

export function StepPhotos({
  visitId,
  serverPhotos,
  editable,
  onServerChange,
  onUnregisteredChange,
}: {
  visitId: string;
  serverPhotos: ServerPhoto[];
  editable: boolean;
  onServerChange: () => Promise<void>;
  /** Local uploads the server does not know about yet (queued/failed before registration). */
  onUnregisteredChange: (count: number) => void;
}) {
  const [items, setItems] = useState<LocalItem[]>([]);
  const blobs = useRef(new Map<string, Blob>());
  const inFlight = useRef(new Set<string>());
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const objectUrls = useRef<string[]>([]);
  const previewFor = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    objectUrls.current.push(url);
    return url;
  };
  const serverRef = useRef(serverPhotos);
  serverRef.current = serverPhotos;
  const fetchedPreviews = useRef(false);

  // Lazily fetch signed preview URLs if Step 2 is opened after initial page load.
  useEffect(() => {
    if (fetchedPreviews.current) return;
    if (serverPhotos.some((p) => p.status === "uploaded" && !p.previewUrl)) {
      fetchedPreviews.current = true;
      void onServerChange();
    }
  }, [serverPhotos, onServerChange]);

  const update = useCallback((id: string, patch: Partial<LocalItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  // Restore uploads that did not finish (survives refresh / leaving the app).
  useEffect(() => {
    if (!localPhotos.available()) return;
    let cancelled = false;
    localPhotos
      .listForVisit(visitId)
      .then(async (stored) => {
        if (cancelled) return;
        const restored: LocalItem[] = [];
        for (const p of stored) {
          const server = serverRef.current.find((s) => s.id === p.id);
          if (server?.status === "uploaded") {
            await localPhotos.remove(p.id).catch(() => {});
            continue;
          }
          blobs.current.set(p.id, p.blob);
          restored.push({
            id: p.id, name: p.name, size: p.size, type: p.type, status: "queued", progress: 0,
            previewUrl: previewFor(p.blob),
          });
        }
        if (restored.length) {
          setItems((prev) => [...prev, ...restored.filter((r) => !prev.some((x) => x.id === r.id))]);
          toast.info(`Retrying ${restored.length} photo upload(s) that did not finish`);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visitId]);

  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const upload = useCallback(
    async (item: LocalItem) => {
      if (inFlight.current.has(item.id)) return;
      inFlight.current.add(item.id);
      try {
        const blob = blobs.current.get(item.id) ?? (await localPhotos.get(item.id).catch(() => undefined))?.blob;
        if (!blob) {
          update(item.id, { status: "failed", error: "The file is no longer on this device. Remove it and add it again." });
          return;
        }
        update(item.id, { status: "uploading", progress: 0, error: undefined });
        const attemptUpload = async () => {
          const reg = await apiJson<{ signedUrl?: string; alreadyUploaded?: boolean }>(`/api/visits/${visitId}/photos`, {
            method: "POST",
            body: JSON.stringify({ id: item.id, name: item.name, type: item.type, size: item.size }),
          });
          if (!reg.alreadyUploaded && reg.signedUrl) {
            await putToSignedUrl(reg.signedUrl, blob, item.type, (p) => update(item.id, { progress: p }));
            update(item.id, { status: "verifying", progress: 1 });
            await apiJson(`/api/visits/${visitId}/photos/${item.id}/complete`, { method: "POST" });
          }
        };
        try {
          await attemptUpload();
        } catch {
          // Automatic one-time retry on transient first-attempt network/signing glitches.
          await new Promise((r) => setTimeout(r, 350));
          await attemptUpload();
        }
        update(item.id, { status: "uploaded", progress: 1 });
        await localPhotos.remove(item.id).catch(() => {});
        await onServerChange();
        toast.success(`Uploaded ${item.name}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Upload failed";
        update(item.id, { status: "failed", error: msg });
        toast.error(`${item.name}: ${msg}`);
      } finally {
        inFlight.current.delete(item.id);
      }
    },
    [visitId, update, onServerChange],
  );

  // Upload queue: a few at a time.
  useEffect(() => {
    const active = items.filter((i) => i.status === "uploading" || i.status === "verifying").length;
    const next = items.filter((i) => i.status === "queued" && !inFlight.current.has(i.id)).slice(0, Math.max(0, MAX_PARALLEL - active));
    for (const item of next) void upload(item);
  }, [items, upload]);

  const serverIds = useMemo(() => new Set(serverPhotos.map((p) => p.id)), [serverPhotos]);
  useEffect(() => {
    onUnregisteredChange(items.filter((i) => i.status !== "uploaded" && !serverIds.has(i.id)).length);
  }, [items, serverIds, onUnregisteredChange]);

  async function addFiles(files: File[]) {
    if (!files.length) return;
    const added: LocalItem[] = [];
    for (const file of files) {
      const rawType = inferContentType(file);
      if (!ALLOWED_PHOTO_TYPES.includes(rawType)) {
        toast.error(`${file.name}: only JPEG, PNG, WebP or HEIC photos can be added`);
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        toast.error(`${file.name} is larger than 30 MB`);
        continue;
      }
      const prepared = await compressPhoto(file, rawType);
      const id = crypto.randomUUID();
      blobs.current.set(id, prepared.blob);
      if (localPhotos.available()) {
        await localPhotos
          .put({
            id,
            visitId,
            name: prepared.name || `photo-${id.slice(0, 8)}.jpg`,
            type: prepared.type,
            size: prepared.size,
            blob: prepared.blob,
            createdAt: Date.now(),
          })
          .catch(() => {});
      }
      added.push({
        id,
        name: prepared.name || `photo-${id.slice(0, 8)}.jpg`,
        size: prepared.size,
        type: prepared.type,
        status: "queued",
        progress: 0,
        previewUrl: previewFor(prepared.blob),
      });
    }
    setItems((prev) => [...prev, ...added]);
  }

  async function remove(d: DisplayItem) {
    if (d.status === "uploaded" && !window.confirm("Remove this uploaded photo from the visit?")) return;
    try {
      await apiJson(`/api/visits/${visitId}/photos/${d.id}`, { method: "DELETE" });
      await localPhotos.remove(d.id).catch(() => {});
      blobs.current.delete(d.id);
      setItems((prev) => prev.filter((i) => i.id !== d.id));
      await onServerChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove the photo");
    }
  }

  const display: DisplayItem[] = useMemo(() => {
    const localById = new Map(items.map((i) => [i.id, i]));
    const out: DisplayItem[] = [];
    for (const s of serverPhotos) {
      const local = localById.get(s.id);
      if (s.status === "uploaded") {
        out.push({ id: s.id, name: s.original_name, status: "uploaded", progress: 1, previewUrl: local?.previewUrl ?? s.previewUrl });
      } else if (local) {
        out.push(local);
      } else {
        out.push({
          id: s.id, name: s.original_name, status: "orphaned", progress: 0, previewUrl: null,
          error: "This upload did not finish and the file is not on this device. Remove it, then add the photo again.",
        });
      }
      localById.delete(s.id);
    }
    for (const local of localById.values()) out.push(local);
    return out;
  }, [items, serverPhotos]);

  const counts = {
    uploaded: display.filter((d) => d.status === "uploaded").length,
    active: display.filter((d) => d.status === "queued" || d.status === "uploading" || d.status === "verifying").length,
    failed: display.filter((d) => d.status === "failed" || d.status === "orphaned").length,
  };

  return (
    <div className="space-y-4">
      {editable && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-12" onClick={() => cameraInput.current?.click()}>
              <Camera aria-hidden /> Take photo
            </Button>
            <Button className="h-12" variant="outline" onClick={() => fileInput.current?.click()}>
              <Upload aria-hidden /> Upload photos
            </Button>
          </div>
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = "";
              void addFiles(files);
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = "";
              void addFiles(files);
            }}
          />
          <p className="text-xs text-muted-foreground">
            Typically 10–20 photos per visit. If the camera does not open or permission is blocked, use Upload photos to pick
            pictures from the gallery.
          </p>
        </>
      )}

      <p className="text-sm" role="status" aria-live="polite">
        <span className="font-medium">{counts.uploaded} uploaded</span>
        {counts.active > 0 && <span className="text-muted-foreground"> · {counts.active} uploading</span>}
        {counts.failed > 0 && <span className="text-destructive"> · {counts.failed} need attention</span>}
      </p>

      {display.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
          <ImageIcon className="size-6" aria-hidden />
          No photos yet.
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {display.map((d) => (
            <li key={d.id} className="overflow-hidden rounded-lg border bg-card">
              <div className="relative aspect-square bg-muted">
                {d.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={d.previewUrl}
                    alt={d.name}
                    className="size-full object-cover"
                    loading="lazy"
                    onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")}
                  />
                ) : (
                  <div className="grid size-full place-items-center text-muted-foreground">
                    <ImageIcon className="size-6" aria-hidden />
                  </div>
                )}
                <div className="absolute left-1.5 top-1.5">
                  <PhotoStatus status={d.status} progress={d.progress} />
                </div>
                {(d.status === "uploading" || d.status === "queued") && (
                  <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/20">
                    <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(d.progress * 100)}%` }} />
                  </div>
                )}
              </div>
              <div className="space-y-1.5 p-2">
                <div className="truncate text-xs" title={d.name}>{d.name}</div>
                {d.error && <p className="text-xs text-destructive">{d.error}</p>}
                {editable && (
                  <div className="flex gap-1.5">
                    {d.status === "failed" && (
                      <Button size="sm" variant="outline" className="h-8 flex-1" onClick={() => update(d.id, { status: "queued", error: undefined })}>
                        <RotateCcw aria-hidden /> Retry
                      </Button>
                    )}
                    {(d.status === "failed" || d.status === "orphaned" || d.status === "uploaded") && (
                      <Button size="sm" variant="ghost" className="h-8" onClick={() => remove(d)} aria-label={`Remove ${d.name}`}>
                        <Trash2 aria-hidden />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PhotoStatus({ status, progress }: { status: DisplayItem["status"]; progress: number }) {
  const base = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium shadow-sm";
  if (status === "uploaded")
    return <span className={cn(base, "bg-success text-white")}><CheckCircle2 className="size-3" aria-hidden /> Saved</span>;
  if (status === "failed" || status === "orphaned")
    return <span className={cn(base, "bg-destructive text-white")}><AlertCircle className="size-3" aria-hidden /> Failed</span>;
  if (status === "queued") return <span className={cn(base, "bg-background/90")}>Waiting</span>;
  return (
    <span className={cn(base, "bg-background/90")}>
      <Loader2 className="size-3 animate-spin" aria-hidden />
      {status === "verifying" ? "Saving" : `${Math.round(progress * 100)}%`}
    </span>
  );
}
