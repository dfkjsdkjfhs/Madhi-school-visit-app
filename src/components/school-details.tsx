import { ExternalLink, MapPin, Phone } from "lucide-react";
import type { SchoolDetails } from "@/lib/data";

function Tel({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return (
    <a href={`tel:${digits.length === 10 ? `+91${digits}` : digits}`} className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
      <Phone className="size-3" aria-hidden />
      {phone}
    </a>
  );
}

export function SchoolDetailsCard({ school }: { school: SchoolDetails }) {
  return (
    <section aria-labelledby="school-heading" className="space-y-3 rounded-xl border bg-card p-4">
      <div>
        <p className="text-xs text-muted-foreground">
          {school.district} › {school.block} › {school.cluster.name}
        </p>
        <h1 id="school-heading" className="text-lg font-semibold leading-snug">{school.name}</h1>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">UDISE code</dt>
          <dd className="font-mono">{school.udise}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Category</dt>
          <dd>{school.category ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Location</dt>
          <dd>{school.location_label ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Distance</dt>
          <dd>{school.distance_text ?? "—"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-muted-foreground">Mapped BRTE</dt>
          <dd className="flex flex-wrap items-center gap-x-2">
            {school.brte ? (
              <>
                <span>{school.brte.name}</span>
                <Tel phone={school.brte.phone || null} />
              </>
            ) : (
              "Not mapped"
            )}
          </dd>
        </div>
        {school.hm_name && (
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">Head master</dt>
            <dd className="flex flex-wrap items-center gap-x-2">
              <span>{school.hm_name}</span>
              <Tel phone={school.hm_phone} />
            </dd>
          </div>
        )}
        <div className="col-span-2">
          <dt className="text-xs text-muted-foreground">Teachers</dt>
          <dd>
            {school.teachers.length === 0 ? (
              "None listed"
            ) : (
              <ul className="space-y-0.5">
                {school.teachers.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-2">
                    <span>{t.name}</span>
                    <Tel phone={t.phone} />
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {school.map_url && (
          <a href={school.map_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-accent">
            <MapPin className="size-4" aria-hidden /> Map
          </a>
        )}
        {school.profile_url && (
          <a href={school.profile_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-accent">
            <ExternalLink className="size-4" aria-hidden /> School profile
          </a>
        )}
      </div>
    </section>
  );
}
