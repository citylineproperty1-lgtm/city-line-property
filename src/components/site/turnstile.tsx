"use client";

/**
 * Cloudflare Turnstile widget (invisible CAPTCHA, free).
 *
 * Dormant by design: renders nothing until NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * is configured in the environment. Forms can check TURNSTILE_ENABLED to
 * know whether a token is required before submitting.
 *
 * When the key is present the widget loads Cloudflare's script, renders a
 * flexible-size widget and reports the token up via onTokenChange.
 */

import { useEffect, useRef, useState } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const TURNSTILE_ENABLED = SITE_KEY.length > 0;

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Minimal typings for the Turnstile global. */
interface TurnstileGlobal {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileGlobal;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src^="${SCRIPT_SRC}"]`);
      const script = existing ?? document.createElement("script");
      const done = () => resolve();
      const fail = () => {
        scriptPromise = null; // allow a retry on next mount
        reject(new Error("Turnstile script failed to load"));
      };
      if (existing) {
        if (window.turnstile) done();
        else {
          script.addEventListener("load", done, { once: true });
          script.addEventListener("error", fail, { once: true });
        }
      } else {
        script.src = SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.addEventListener("load", done, { once: true });
        script.addEventListener("error", fail, { once: true });
        document.head.appendChild(script);
      }
    });
  }
  return scriptPromise;
}

export function TurnstileField({
  onTokenChange,
  className,
}: {
  /** Receives the widget token (null when expired/reset). */
  onTokenChange: (token: string | null) => void;
  className?: string;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const tokenCbRef = useRef(onTokenChange);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    tokenCbRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !holderRef.current || !window.turnstile) return;
        // Defensive: don't double-render if React re-runs the effect.
        if (widgetIdRef.current !== null) return;
        widgetIdRef.current = window.turnstile.render(holderRef.current, {
          sitekey: SITE_KEY,
          theme: "light",
          size: "flexible",
          callback: (token: string) => tokenCbRef.current(token),
          "expired-callback": () => tokenCbRef.current(null),
          "error-callback": () => {
            tokenCbRef.current(null);
            return true; // suppress Turnstile's console noise
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* widget already gone */
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  if (!SITE_KEY) return null; // dormant — no key configured yet

  if (failed) {
    return (
      <p className={className} role="status">
        Verification box could not load — you can still submit, our team will
        review your message.
      </p>
    );
  }

  return (
    <div
      ref={holderRef}
      className={className}
      aria-label="Spam verification"
      data-testid="turnstile-widget"
    />
  );
}
