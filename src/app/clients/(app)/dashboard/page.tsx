"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AddClientDialog } from "@/components/clients/add-client-dialog";
import { StatusBadge } from "@/components/clients/shell";
import { fmtKarachi, dueLabel } from "@/lib/clients/time";
import { STATUS_LABEL } from "@/lib/clients/types";
import type { Lookups, SummaryData } from "@/lib/clients/types";

/**
 * Staff dashboard (spec §4): Add New Client, My Client Records, category
 * tiles (counts respect permissions), upcoming follow-ups, recent entries.
 */
export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<SummaryData | null>(null);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [error, setError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [preset, setPreset] = useState<string | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([
        fetch("/api/clients/summary").then((r) => (r.ok ? r.json() : Promise.reject(new Error("summary")))),
        fetch("/api/clients/lookups").then((r) => (r.ok ? r.json() : Promise.reject(new Error("lookups")))),
      ]);
      setData(s as SummaryData);
      setLookups(l as Lookups);
    } catch {
      setError("Could not load the dashboard. Please refresh.");
    }
  }, []);

  useEffect(() => {
    // deferred one tick — keeps setState out of the synchronous effect path
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  function openAdd(categorySlug?: string) {
    setPreset(categorySlug);
    setAddOpen(true);
  }

  if (error && !data) {
    return <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Client requirements, follow-ups and quick actions</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openAdd()} className="min-h-[44px]">+ Add New Client</Button>
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/clients/records">My Client Records</Link>
          </Button>
        </div>
      </div>

      {/* stat row */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Total clients", value: data?.totalClients },
          { label: "Active requirements", value: data?.activeRequirements },
          { label: "New entries today", value: data?.newToday },
        ].map((s) => (
          <Card key={s.label} className="border-border">
            <CardContent className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{s.label}</p>
              {s.value === undefined ? (
                <Skeleton className="mt-2 h-7 w-14" />
              ) : (
                <p className="mt-1 text-2xl font-bold text-foreground">{s.value}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* category tiles */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Client Categories
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(data?.categoryCounts || Array.from({ length: 7 }).map(() => null)).map((c, i) =>
            c ? (
              <button
                key={c.categoryId}
                onClick={() => router.push(`/clients/records?category=${c.slug}`)}
                className="group rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <p className="text-2xl font-bold text-foreground">{c.count}</p>
                <p className="mt-1 text-xs font-medium text-muted-foreground group-hover:text-primary">{c.name}</p>
              </button>
            ) : (
              <Skeleton key={`cat-${i}`} className="h-[86px] rounded-xl" />
            )
          )}
        </div>
      </section>

      {/* follow-ups */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Overdue follow-ups</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/clients/follow-ups">All follow-ups</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {data === null ? (
              <Skeleton className="h-16 w-full" />
            ) : data.overdue.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">Nothing overdue — good job.</p>
            ) : (
              data.overdue.slice(0, 5).map((f) => <FollowUpLine key={f.id} item={f} overdue />)
            )}
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <CardTitle className="text-base">Upcoming (next 7 days)</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/clients/follow-ups">All follow-ups</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {data === null ? (
              <Skeleton className="h-16 w-full" />
            ) : data.upcoming.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">No follow-ups scheduled for the next 7 days.</p>
            ) : (
              data.upcoming.slice(0, 5).map((f) => <FollowUpLine key={f.id} item={f} />)
            )}
          </CardContent>
        </Card>
      </div>

      {/* recent entries */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Recent entries
        </h2>
        <Card className="border-border">
          <CardContent className="divide-y divide-border/60 p-0">
            {data === null ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : data.recent.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                No records yet — click “Add New Client” to enter the first requirement.
              </p>
            ) : (
              data.recent.map((r) => (
                <Link
                  key={r.id}
                  href={`/clients/clients/${r.client.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 p-4 transition-colors hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {r.client.name} <span className="text-xs font-normal text-muted-foreground">({r.client.code})</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{r.summary}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={r.status} />
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtKarachi(r.createdAt)}</span>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {lookups ? (
        <AddClientDialog
          open={addOpen}
          onClose={() => setAddOpen(false)}
          lookups={lookups}
          presetCategorySlug={preset}
          onSaved={() => load()}
        />
      ) : null}
    </div>
  );
}

function FollowUpLine({
  item,
  overdue = false,
}: {
  item: SummaryData["overdue"][number];
  overdue?: boolean;
}) {
  return (
    <Link
      href={`/clients/clients/${item.client.id}`}
      className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 transition-colors hover:bg-muted/50"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">
          {item.client.name} <span className="text-xs font-normal text-muted-foreground">({item.client.code})</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">{item.requirementSummary}</p>
      </div>
      <div className="text-right">
        <p className={`text-xs font-semibold ${overdue ? "text-destructive" : "text-primary"}`}>{dueLabel(item.dueAt)}</p>
        <p className="text-[11px] text-muted-foreground">{STATUS_LABEL[item.requirementStatus]}</p>
      </div>
    </Link>
  );
}
