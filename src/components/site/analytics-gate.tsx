"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";

/**
 * Consent-gated Google Analytics 4 loader.
 *
 * Replaces the always-on <Script> tags in the root layout: gtag.js is NOT
 * downloaded until the visitor accepts the cookie banner. The banner fires
 * `clp:consent` on the window when consent is granted; this component then
 * injects the scripts once. Until then analytics is truly off — no cookies,
 * no network requests, nothing.
 *
 * Also installs ONE delegated click listener that covers every tel: and
 * wa.me link on the site (header, footer, cards, bubble, future sections)
 * without touching each component — call_click / whatsapp_click events.
 *
 * trackEvent() (src/lib/analytics.ts) is already a safe no-op while
 * window.gtag is missing, so every existing call site keeps working.
 */

const GA4_ID = "G-1JLS4S6NSX";
const CONSENT_KEY = "clp-cookie-consent";
const CONSENT_EVENT = "clp:consent";

let injected = false;

function injectGa() {
  if (injected || typeof document === "undefined") return;
  injected = true;

  const gtagJs = document.createElement("script");
  gtagJs.async = true;
  gtagJs.src = `https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`;
  document.head.appendChild(gtagJs);

  const inline = document.createElement("script");
  inline.textContent =
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}" +
    `gtag('js',new Date());gtag('config','${GA4_ID}');`;
  document.head.appendChild(inline);
}

/** Rough spot on the page where a contact link lives, for GA dimensions. */
function clickLocation(el: Element): string {
  const tagged = el.closest("[data-track-location]");
  const tag = tagged?.getAttribute("data-track-location");
  if (tag) return tag;
  const landmark = el.closest("header, footer, nav, aside");
  return landmark ? landmark.tagName.toLowerCase() : "main";
}

export function AnalyticsGate() {
  useEffect(() => {
    const sync = () => {
      try {
        if (localStorage.getItem(CONSENT_KEY) === "accepted") injectGa();
      } catch {
        /* storage unavailable — analytics simply stays off */
      }
    };
    sync();
    window.addEventListener(CONSENT_EVENT, sync);

    // Delegated contact-link tracking — one listener for the whole site.
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const link = target?.closest?.("a[href^='tel:'], a[href^='https://wa.me']");
      if (!link) return;
      const href = link.getAttribute("href") ?? "";
      const where = clickLocation(link);
      if (href.startsWith("tel:")) trackEvent("call_click", { location: where });
      else trackEvent("whatsapp_click", { location: where });
    };
    document.addEventListener("click", onClick);

    return () => {
      window.removeEventListener(CONSENT_EVENT, sync);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return null;
}
