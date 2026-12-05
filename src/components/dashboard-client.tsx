"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Loader2, LocateFixed, MapPin } from "lucide-react";
import { DirectoryTree } from "@/components/directory-tree";
import { SummaryCards, type StatusFilter } from "@/components/summary-cards";
import { Button } from "@/components/ui/button";
import type { DirectoryTree as Tree, NearbySchool } from "@/lib/data";
import { apiJson } from "@/lib/photos/upload";

export function DashboardClient({
  tree,
  counts,
}: {
  tree: Tree;
  counts: { total: number; completed: number; inProgress: number; remaining: number };
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tab, setTab] = useState<"directory" | "nearby">("directory");
  const [gpsStatus, setGpsStatus] = useState<"idle" | "locating" | "ready" | "denied" | "unavailable">("idle");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbySchools, setNearbySchools] = useState<NearbySchool[]>([]);

  const locateNearby = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("unavailable");
      return;
    }
    setGpsStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        try {
          const res = await apiJson<{ schools: NearbySchool[] }>(`/api/schools/nearby?lat=${lat}&lng=${lng}`);
          setNearbySchools(res.schools);
          setGpsStatus("ready");
        } catch {
          setGpsStatus("unavailable");
        }
      },
      () => {
        setGpsStatus("denied");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    if (tab === "nearby" && gpsStatus === "idle") {
      locateNearby();
    }
  }, [tab, gpsStatus, locateNearby]);

  return (
    <div className="space-y-6">
      <SummaryCards
        counts={counts}
        activeFilter={statusFilter}
        onSelectFilter={(f) => {
          setStatusFilter(f);
          setTab("directory");
        }}
      />

      <div className="space-y-3">
        <div className="inline-flex rounded-lg border bg-card p-1" role="tablist" aria-label="Dashboard sections">
          <Button
            type="button"
            role="tab"
            aria-selected={tab === "directory"}
            size="sm"
            variant={tab === "directory" ? "default" : "ghost"}
            onClick={() => setTab("directory")}
          >
            School directory
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={tab === "nearby"}
            size="sm"
            variant={tab === "nearby" ? "default" : "ghost"}
            onClick={() => setTab("nearby")}
          >
            Nearby Schools
          </Button>
        </div>

        {tab === "directory" ? (
          <DirectoryTree tree={tree} statusFilter={statusFilter} onClearFilter={() => setStatusFilter("all")} />
        ) : (
          <div className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Nearby Schools</h2>
                <p className="text-xs text-muted-foreground">
                  Uses your device&apos;s current GPS location to find remaining unvisited schools closest to you.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={locateNearby} disabled={gpsStatus === "locating"}>
                <LocateFixed className="size-3.5" aria-hidden />
                {gpsStatus === "locating" ? "Locating…" : "Refresh GPS"}
              </Button>
            </div>

            {gpsStatus === "locating" && (
              <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Requesting GPS location and finding nearby schools…
              </p>
            )}
            {gpsStatus === "denied" && (
              <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
                <p className="font-medium">Location access is needed</p>
                <p className="text-xs text-muted-foreground">
                  Please allow location access in your browser settings, then tap <strong>Refresh GPS</strong> to sort unvisited schools by distance from where you are now.
                </p>
              </div>
            )}
            {gpsStatus === "unavailable" && (
              <p className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
                GPS location is unavailable on this device right now. Use a mobile device with location enabled, or browse the School directory tab.
              </p>
            )}
            {gpsStatus === "ready" && nearbySchools.length === 0 && (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                All schools have been completed!
              </p>
            )}
            {gpsStatus === "ready" && nearbySchools.length > 0 && (
              <ul className="space-y-2">
                {nearbySchools.map((s) => {
                  const directionsUrl = coords
                    ? `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&destination=${s.lat},${s.lng}`
                    : s.mapUrl;
                  return (
                    <li key={s.udise} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                      <Link href={`/schools/${s.udise}`} className="min-w-0 flex-1 hover:underline">
                        <div className="truncate font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.udise} · {s.distanceKm} km away
                        </div>
                      </Link>
                      {directionsUrl && (
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border px-3 text-xs hover:bg-accent"
                        >
                          <MapPin className="size-3.5" aria-hidden /> Directions
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
