import { Skeleton } from "@/components/ui/skeleton";

export default function SchoolLoading() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4 pb-16">
      <Skeleton className="h-5 w-24" />
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-6 w-72" />
        <div className="grid grid-cols-2 gap-3 pt-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    </main>
  );
}
