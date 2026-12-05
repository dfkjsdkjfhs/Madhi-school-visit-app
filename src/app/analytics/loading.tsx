import { Skeleton } from "@/components/ui/skeleton";

export default function AnalyticsLoading() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-5">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-52 rounded-xl" />
      <Skeleton className="h-52 rounded-xl" />
    </main>
  );
}
