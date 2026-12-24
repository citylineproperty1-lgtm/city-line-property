import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/clients/login-form";

/**
 * /clients/login — Private Client Department login. Standalone page: no site
 * navigation, no analytics, noindex (hidden URLs are not security — every
 * API and page is guarded server-side; this screen is only the door).
 */
export const metadata: Metadata = {
  title: "Staff Sign In",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default function ClientDeptLoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Suspense
        fallback={
          <div className="w-full max-w-sm animate-pulse rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Loading sign in…
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  );
}
