import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (isSupabaseConfigured()) redirect("/");
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-10">
      <h1 className="text-xl font-semibold">Supabase is not configured</h1>
      <p className="text-muted-foreground">
        Copy <code>.env.example</code> to <code>.env.local</code>, set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart the dev server. See README.md for the full setup.
      </p>
    </main>
  );
}
