import Link from "next/link";
import { LogOut } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import type { AuthContext } from "@/lib/auth";

export function AppHeader({ ctx }: { ctx: AuthContext }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
        <Link href="/" className="rounded-md focus-visible:outline-2">
          <BrandMark />
        </Link>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="hidden min-w-0 truncate text-xs text-muted-foreground sm:block">
            {ctx.email}
          </span>
          <ThemeToggle />
          <form action="/auth/signout" method="post">
            <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
              <LogOut />
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
