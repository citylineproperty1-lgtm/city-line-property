import { notFound } from "next/navigation";
import { originalPath, parseSeoPath, getSeoProperty, getAreaGuide } from "@/lib/seo-path";
import HomeShell from "@/components/site/home-shell";

/**
 * Server page wrapper — the only place inside the root not-found boundary.
 * Dead real URLs (/property/<id>, /areas/<slug> that do not map to a
 * published listing / known area guide) call notFound() HERE so the branded
 * app/not-found.tsx renders INSIDE the root layout with a real 404 status.
 * (Throwing from layout.tsx itself yields a 404 status but an empty body —
 * the boundary wraps the page segment, not the layout.)
 *
 * React's cache() in seo-path.ts dedupes these lookups with the
 * generateMetadata/SeoJsonLd queries within the same server render.
 */
export default async function Page() {
  const target = parseSeoPath(await originalPath());
  if (target?.kind === "property" && !(await getSeoProperty(target.id))) notFound();
  if (target?.kind === "area" && !(await getAreaGuide(target.slug))) notFound();
  return <HomeShell />;
}
