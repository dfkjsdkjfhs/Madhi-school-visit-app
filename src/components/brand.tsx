/** Madhi Foundation brand logo, styled to stay crisp in both light and dark themes. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-1 transition-colors dark:bg-white/95 ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/madhi-logo.png" alt="Madhi Foundation" className="h-7 w-auto object-contain" />
    </span>
  );
}
