import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { SignInButton } from "./sign-in-button";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/setup");
  const { next, error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(next?.startsWith("/") ? next : "/");

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <BrandMark className="text-lg" />
        <ThemeToggle />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">School visits</CardTitle>
          <CardDescription>Sign in with your email and password or Google account.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Sign-in did not complete: {error}
            </p>
          )}
          <SignInButton next={next?.startsWith("/") ? next : "/"} />
        </CardContent>
      </Card>
    </main>
  );
}
