import { db } from "@/lib/db";
import { FAQS } from "@/lib/faq";
import { AREA_GUIDES } from "@/lib/areas";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

function formatPrice(price: number, status: string): string {
  const n = price.toLocaleString("en-PK");
  return status === "RENT" ? `PKR ${n}/mo` : `PKR ${n}`;
}

/**
 * Server-rendered, crawlable homepage content (rendered inside <SeoGate> so
 * it is removed from the DOM when the visitor navigates to another hash view).
 * Real, visible, useful text — area links and category links deep into the SPA.
 * Never throws — if the database is unavailable the block renders without data.
 */
export async function SeoContent() {
  let categories: { name: string; slug: string }[] = [];
  let featured: { id: string; title: string; price: number; status: string }[] = [];
  let all: { id: string; title: string; price: number; status: string }[] = [];
  let total = 0;
  try {
    const [cats, props, every, count] = await Promise.all([
      db.category.findMany({
        orderBy: { sortOrder: "asc" },
        select: { name: true, slug: true },
      }),
      db.property.findMany({
        where: { featured: true, published: true },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, title: true, price: true, status: true },
      }),
      db.property.findMany({
        where: { published: true },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, title: true, price: true, status: true },
      }),
      db.property.count({ where: { published: true } }),
    ]);
    categories = cats;
    featured = props;
    all = every;
    total = count;
  } catch {
    // fall through with empty data — static text below still renders
  }

  return (
    <section
      aria-label="About City Line Property"
      className="border-t border-border bg-card"
    >
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          City Line Property — Real Estate Agency in Etihad Town, Lahore
        </h2>
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            <strong className="font-semibold text-foreground">City Line Property</strong> is a
            trusted property dealer and real estate agency located at 151-C Etihad Town Phase 1,
            Lahore. We help clients buy, sell and rent residential plots, commercial plots, houses,
            apartments and commercial property across Etihad Town Phase 1, Etihad Town Phase 2,
            Royal Enclave, Premier Enclave and Overseas Block — with only{" "}
            <strong className="font-semibold text-foreground">1% commission</strong>, direct
            dealing and no hidden margin or middlemen.
          </p>
          <p>
            Searching for a trusted <strong className="font-semibold text-foreground">property
            dealer near Raiwind Road, Lahore</strong>? Cityline Property — also known as City
            Line Property — serves families, investors and overseas Pakistanis who want to buy,
            sell or rent property in Etihad Town Lahore without stress. Every listing is verified
            by our team, files are transferred with proper documentation, and every deal closes at
            just 1% commission.
          </p>
          <p>
            Browse our {total > 0 ? `${total} ` : ""}verified listings or call us at{" "}
            <a href="tel:+923094499940" className="font-medium text-primary hover:underline">
              0309 4499940
            </a>{" "}
            /{" "}
            <a href="tel:+923218422109" className="font-medium text-primary hover:underline">
              0321 8422109
            </a>{" "}
            — we answer on WhatsApp too.
          </p>
        </div>

        <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
              Areas We Cover
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {/* Real, crawlable links to the SSR area-guide pages
                  (/areas/<slug>) — the strongest internal-linking route to
                  the local-search landing pages. */}
              {AREA_GUIDES.map((g) => (
                <li key={g.slug}>
                  <a
                    className="transition-colors hover:text-primary hover:underline"
                    href={`/areas/${g.slug}`}
                  >
                    Property in {g.name}, Lahore
                  </a>
                </li>
              ))}
              <li>
                <a
                  className="transition-colors hover:text-primary hover:underline"
                  href="/areas"
                >
                  All area guides — prices, amenities & investment outlook
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
              Property Categories
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {categories.map((c) => (
                <li key={c.slug}>
                  <a
                    className="transition-colors hover:text-primary hover:underline"
                    href={`/properties?type=${c.slug}`}
                  >
                    {c.name} in Etihad Town, Lahore
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
              360° Virtual Tours
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>
                <a
                  className="transition-colors hover:text-primary hover:underline"
                  href="/properties"
                >
                  Every listing opens with its own 3D tour — houses, plots and interiors in 360°
                </a>
              </li>
              <li>
                <a
                  className="transition-colors hover:text-primary hover:underline"
                  href="/areas"
                >
                  Etihad Town area guides — streets, prices and the blocks we cover
                </a>
              </li>
            </ul>
          </div>

          {featured.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
                Featured Listings
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                {featured.map((p) => (
                  <li key={p.id}>
                    <a
                      className="transition-colors hover:text-primary hover:underline"
                      href={`/property/${p.id}`}
                    >
                      {p.title} — {formatPrice(p.price, p.status)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {all.length > 0 && (
          <div className="mt-10">
            <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
              All Current Listings
            </h3>
            <ul className="mt-3 grid gap-x-8 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2">
              {all.map((p) => (
                <li key={p.id}>
                  <a
                    className="transition-colors hover:text-primary hover:underline"
                    href={`/property/${p.id}`}
                  >
                    {p.title} — {formatPrice(p.price, p.status)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-10">
          <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
            Frequently Asked Questions
          </h3>
          <Accordion
            type="single"
            collapsible
            className="mt-3 rounded-xl border border-border bg-background px-4"
          >
            {FAQS.map((f, i) => (
              <AccordionItem key={f.q} value={`faq-${i}`} className="last:border-b-0">
                <AccordionTrigger className="text-left text-sm font-semibold text-foreground hover:no-underline">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        <p className="mt-8 border-t border-border pt-6 text-xs leading-relaxed text-muted-foreground">
          City Line Property · 151-C Etihad Town Phase 1, Lahore, Punjab, Pakistan · Phone 0309
          4499940 · 0321 8422109 · WhatsApp +92 309 4499940 · Open daily 10:00–20:00
        </p>
      </div>
    </section>
  );
}
