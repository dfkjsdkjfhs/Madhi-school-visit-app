import { Skeleton } from "@/components/ui/skeleton";

export default function VisitLoading() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </main>
  );
}
