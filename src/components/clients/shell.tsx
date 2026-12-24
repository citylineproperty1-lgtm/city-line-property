"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { StaffRole } from "@/lib/clients/types";

/**
 * Department shell: brand header + nav + staff identity + logout.
 * Separate staff navigation — the public site and the property admin panel
 * are never linked here (spec §13).
 */

const NAV = [
  { href: "/clients/dashboard", label: "Dashboard" },
  { href: "/clients/records", label: "Records" },
  { href: "/clients/follow-ups", label: "Follow-ups" },
];

export function DeptShell({
  staff,
  children,
}: {
  staff: { id: string; name: string; role: StaffRole };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/api/clients/auth/logout", { method: "POST" });
    } finally {
      router.replace("/clients/login");
      router.refresh();
    }
  }

  const nav = staff.role === "ADMIN" ? [...NAV, { href: "/clients/admin", label: "Admin" }] : NAV;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/clients/dashboard" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
                  <path d="M12 3 3 8l9 5 9-5-9-5Z" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M3 8v8m18-8v8M7 10.5v5m10-5v5" strokeLinecap="round" />
                </svg>
              </span>
              <span>
                <span className="block text-sm font-bold leading-tight tracking-tight text-foreground">
                  City Line Property
                </span>
                <span className="block text-[11px] leading-tight text-muted-foreground">
                  Private Client Department
                </span>
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:block">
              {staff.name} · <span className="font-medium text-foreground">{staff.role}</span>
            </span>
            <Button variant="outline" size="sm" onClick={logout} disabled={busy} className="min-h-[36px]">
              {busy ? "Signing out…" : "Logout"}
            </Button>
          </div>
        </div>
        <nav aria-label="Department" className="border-t border-border/60">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 py-1.5 sm:px-6">
            {nav.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/clients/account"
              aria-current={pathname.startsWith("/clients/account") ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/clients/account")
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              My Account
            </Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      <footer className="mt-auto border-t border-border/60 py-3 text-center text-[11px] text-muted-foreground">
        City Line Property · Private Client Department · Internal use only
      </footer>
    </div>
  );
}

/**
 * Forced password change (first login / admin reset) — the ONLY screen until
 * the password is changed. Logout available. Never renders any data.
 */
export function ForcedPasswordChange({ name }: { name: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (next.length < 8) {
      setError("New password must be at least 8 characters");
      return;
    }
    if (next !== confirm) {
      setError("New password and confirmation do not match");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/clients/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not change password");
        setBusy(false);
        return;
      }
      router.replace("/clients/dashboard");
      router.refresh();
    } catch {
      setError("Network error — please try again");
      setBusy(false);
    }
  }

  async function logout() {
    try {
      await fetch("/api/clients/auth/logout", { method: "POST" });
    } finally {
      router.replace("/clients/login");
      router.refresh();
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md border-border">
        <CardHeader className="gap-1.5">
          <CardTitle className="text-lg">Set your new password</CardTitle>
          <p className="text-xs text-muted-foreground">
            Welcome, {name}. For security you must set a personal password before using the
            department. Temporary passwords do not work after this.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cur">Temporary / current password</Label>
              <Input id="cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new">New password (min 8 characters)</Label>
              <Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Confirm new password</Label>
              <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {error ? (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="ghost" onClick={logout}>Logout</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    NEW: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    CONTACTED: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    INTERESTED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    FOLLOW_UP: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
    CLOSED: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300",
    NOT_INTERESTED: "bg-red-500/10 text-red-700 dark:text-red-300",
  };
  const label: Record<string, string> = {
    NEW: "New",
    CONTACTED: "Contacted",
    INTERESTED: "Interested",
    FOLLOW_UP: "Follow-up",
    CLOSED: "Closed",
    NOT_INTERESTED: "Not Interested",
  };
  return (
    <Badge variant="outline" className={`whitespace-nowrap ${map[status] || ""}`}>
      {label[status] || status}
    </Badge>
  );
}
