import Link from "next/link";
import { LogOut } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import type { AuthContext } from "@/lib/auth";

const ROLE_LABEL = { admin: "Admin", resource_person: "Resource person", viewer: "Viewer" } as const;

export function AppHeader({ ctx }: { ctx: AuthContext }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
        <Link href="/" className="rounded-md focus-visible:outline-2">
          <BrandMark />
        </Link>
        <div className="flex min-w-0 items-center gap-2">
          <div className="hidden min-w-0 text-right text-xs leading-tight sm:block">
            <div className="truncate font-medium">{ctx.member.display_name ?? ctx.email}</div>
            <div className="text-muted-foreground">{ROLE_LABEL[ctx.role]}</div>
          </div>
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
