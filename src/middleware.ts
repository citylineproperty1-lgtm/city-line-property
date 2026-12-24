import { NextResponse, type NextRequest } from "next/server";

/**
 * 1) Expose the ORIGINAL request path to server components (public SEO).
 *
 * next.config rewrites serve the single-page app shell at real, crawlable
 * URLs (/property/<id>, /properties). The shell is rendered by ONE layout —
 * by default it cannot know which URL it is rendering metadata for. This
 * middleware copies the original pathname into a request header so
 * layout.generateMetadata and SeoJsonLd can emit per-URL titles,
 * descriptions, canonicals and JSON-LD (server-rendered — visible to
 * crawlers with or without JS).
 *
 * 2) Guard the PRIVATE CLIENT DEPARTMENT (/clients/*): any path except the
 * login screen without a staff session cookie is redirected to the login.
 * The cookie is only a fast pre-check — the real session verification
 * (signature + revocation + active account) happens in the (app) layout and
 * in every /api/clients route via getSessionStaff().
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // ---- private client department guard ----
  if (pathname === "/clients" || pathname.startsWith("/clients/")) {
    if (pathname !== "/clients/login") {
      const hasSession = Boolean(req.cookies.get("clp_staff")?.value);
      if (!hasSession) {
        const url = req.nextUrl.clone();
        url.pathname = "/clients/login";
        url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
        return NextResponse.redirect(url);
      }
    }
    // pass the path through so the root layout can suppress public-only
    // blocks (SEO content, JSON-LD, cookie banner, analytics) on /clients/*
    const headers = new Headers(req.headers);
    headers.set("x-clp-original-path", pathname);
    return NextResponse.next({ request: { headers } });
  }

  // ---- public SPA: pass original path through for per-URL SEO metadata ----
  const headers = new Headers(req.headers);
  headers.set("x-clp-original-path", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/property/:path*",
    "/properties",
    "/areas",
    "/areas/:path*",
    "/clients",
    "/clients/:path*",
  ],
};
