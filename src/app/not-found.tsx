/**
 * Branded 404 page. Rendered when the root layout's real-URL gate calls
 * notFound() — i.e. /property/<id> or /areas/<slug> URLs that do not map to
 * a published listing / known area guide. Search engines get a real 404
 * status (no soft-404s); visitors get brand-consistent wayfinding instead
 * of a bare error screen.
 */
export default function NotFound() {
  return (
    <main
      aria-label="Page not found"
      className="flex min-h-[100svh] flex-col items-center justify-center bg-background px-4 py-16 text-center"
    >
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
        404 — page not found
      </p>
      <h1 className="mt-4 max-w-xl text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
        This page has left our inventory.
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
        The page you are looking for does not exist, or this listing is no
        longer available. Browse our live listings instead — or call us
        directly, we answer 7 days a week.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <a
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Back to homepage
        </a>
        <a
          href="/properties"
          className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
        >
          Browse listings
        </a>
        <a
          href="/areas"
          className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
        >
          Area guides
        </a>
      </div>
      <p className="mt-10 text-xs leading-relaxed text-muted-foreground">
        City Line Property · 151-C Etihad Town Phase 1, Lahore ·{" "}
        <a href="tel:+923094499940" className="font-medium text-primary hover:underline">
          0309 4499940
        </a>{" "}
        ·{" "}
        <a href="tel:+923218422109" className="font-medium text-primary hover:underline">
          0321 8422109
        </a>
      </p>
    </main>
  );
}
