"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { AddClientDialog } from "@/components/clients/add-client-dialog";
import { FollowUpDialog } from "@/components/clients/follow-up-dialog";
import { StatusBadge } from "@/components/clients/shell";
import { formatPKR } from "@/lib/format";
import { fmtKarachi, fmtKarachiDate, dueLabel } from "@/lib/clients/time";
import { REQ_STATUSES, STATUS_LABEL } from "@/lib/clients/types";
import type { Lookups, MeInfo, RequirementRow } from "@/lib/clients/types";

/**
 * Client requirement lists (spec §7): one permission-scoped list with
 * category filter (?category=slug from dashboard tiles), search by name /
 * phone / client ID / requirement, filters, sort and pagination. Row →
 * client profile. Quick actions: call, WhatsApp, follow-up.
 */
function RecordsInner() {
  const router = useRouter();
  const params = useSearchParams();

  const [me, setMe] = useState<MeInfo | null>(null);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [rows, setRows] = useState<RequirementRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // filters
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [category, setCategory] = useState(params.get("category") || "");
  const [status, setStatus] = useState("");
  const [societyId, setSocietyId] = useState("");
  const [phaseId, setPhaseId] = useState("");
  const [blockId, setBlockId] = useState("");
  const [sizeMarla, setSizeMarla] = useState("");
  const [budgetFrom, setBudgetFrom] = useState("");
  const [budgetTo, setBudgetTo] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("newest");
  const [staffId, setStaffId] = useState("");
  const [archived, setArchived] = useState(false);

  const [addOpen, setAddOpen] = useState(params.get("new") === "1");
  const [preset, setPreset] = useState<string | undefined>(params.get("category") || undefined);
  const [fuTarget, setFuTarget] = useState<RequirementRow | null>(null);

  const isManager = me ? me.role === "ADMIN" || me.readAll : false;

  // staff accounts for the staff filter (managers only)
  const [staffList, setStaffList] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/clients/auth/me").then(async (r) => {
      if (!r.ok) return;
      const m = (await r.json()) as MeInfo;
      setMe(m);
      if (m.role === "ADMIN" || m.readAll) {
        fetch("/api/clients/admin/staff")
          .then(async (r2) => {
            if (!r2.ok) return;
            const d = (await r2.json()) as { staff: { id: string; name: string; active: boolean }[] };
            setStaffList(d.staff.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name })));
          })
          .catch(() => undefined);
      }
    });
  }, []);

  useEffect(() => {
    fetch("/api/clients/lookups")
      .then(async (r) => (r.ok ? setLookups((await r.json()) as Lookups) : undefined))
      .catch(() => undefined);
  }, []);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (category) sp.set("category", category);
    if (status) sp.set("status", status);
    if (societyId) sp.set("societyId", societyId);
    if (phaseId) sp.set("phaseId", phaseId);
    if (blockId) sp.set("blockId", blockId);
    if (sizeMarla) sp.set("sizeMarla", sizeMarla);
    if (budgetFrom) sp.set("budgetFrom", budgetFrom);
    if (budgetTo) sp.set("budgetTo", budgetTo);
    if (dateFrom) sp.set("dateFrom", dateFrom);
    if (dateTo) sp.set("dateTo", dateTo);
    if (sort !== "newest") sp.set("sort", sort);
    if (staffId && isManager) sp.set("staffId", staffId);
    if (archived) sp.set("archived", "true");
    sp.set("page", String(page));
    sp.set("size", String(size));
    return sp.toString();
  }, [q, category, status, societyId, phaseId, blockId, sizeMarla, budgetFrom, budgetTo, dateFrom, dateTo, sort, staffId, archived, page, size, isManager]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/clients/requirements?${query}`);
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Could not load records");
        setRows([]);
        return;
      }
      const data = (await res.json()) as { rows: RequirementRow[]; total: number; page: number };
      setRows(data.rows);
      setTotal(data.total);
      setPage(data.page);
    } catch {
      setError("Network error — please try again");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  function resetFilters() {
    setQInput(""); setQ(""); setCategory(""); setStatus(""); setSocietyId(""); setPhaseId("");
    setBlockId(""); setSizeMarla(""); setBudgetFrom(""); setBudgetTo(""); setDateFrom(""); setDateTo("");
    setSort("newest"); setStaffId(""); setArchived(false);
    setPage(1);
    router.replace("/clients/records");
  }

  const phases = lookups ? lookups.phases.filter((p) => p.societyId === societyId && p.active) : [];
  const blocks = lookups ? lookups.blocks.filter((b) => b.phaseId === phaseId && b.active) : [];
  const pages = Math.max(1, Math.ceil(total / size));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {category && lookups ? `${lookups.categories.find((c) => c.slug === category)?.name || "Records"}` : "Client Records"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {loading ? "Loading…" : `${total} record${total === 1 ? "" : "s"}${archived ? " (archived)" : ""}`}
          </p>
        </div>
        <Button onClick={() => { setPreset(category || undefined); setAddOpen(true); }} className="min-h-[44px]">
          + Add New Client
        </Button>
      </div>

      {/* filters */}
      <Card className="border-border">
        <CardContent className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="f-q">Search name / phone / client ID / requirement</Label>
            <Input id="f-q" value={qInput} onChange={(e) => { setQInput(e.target.value); setPage(1); }} placeholder="e.g. Ali, 0300…, CLPC-0007, 5 Marla plot" />
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <Select value={category || undefined} onValueChange={(v) => { setCategory(v); setPage(1); }}>
              <SelectTrigger aria-label="Category"><SelectValue placeholder="All categories" /></SelectTrigger>
              <SelectContent>
                {lookups?.categories.filter((c) => c.active).map((c) => (
                  <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={status || undefined} onValueChange={(v) => { setStatus(v); setPage(1); }}>
              <SelectTrigger aria-label="Status"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                {REQ_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Society</Label>
            <Select value={societyId || undefined} onValueChange={(v) => { setSocietyId(v); setPhaseId(""); setBlockId(""); setPage(1); }}>
              <SelectTrigger aria-label="Society"><SelectValue placeholder="All societies" /></SelectTrigger>
              <SelectContent>
                {lookups?.societies.filter((s) => s.active).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Phase</Label>
            <Select value={phaseId || undefined} onValueChange={(v) => { setPhaseId(v); setBlockId(""); setPage(1); }} disabled={!societyId}>
              <SelectTrigger aria-label="Phase"><SelectValue placeholder={societyId ? "All phases" : "—"} /></SelectTrigger>
              <SelectContent>
                {phases.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Block</Label>
            <Select value={blockId || undefined} onValueChange={(v) => { setBlockId(v); setPage(1); }} disabled={!phaseId || blocks.length === 0}>
              <SelectTrigger aria-label="Block"><SelectValue placeholder={phaseId && blocks.length ? "All blocks" : "—"} /></SelectTrigger>
              <SelectContent>
                {blocks.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Size (Marla)</Label>
            <Input type="number" min="0" step="0.5" value={sizeMarla} onChange={(e) => { setSizeMarla(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Budget from (PKR)</Label>
            <Input type="number" min="0" value={budgetFrom} onChange={(e) => { setBudgetFrom(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Budget to (PKR)</Label>
            <Input type="number" min="0" value={budgetTo} onChange={(e) => { setBudgetTo(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Added from</Label>
            <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Added to</Label>
            <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
          </div>
          <div className="space-y-1">
            <Label>Sort</Label>
            <Select value={sort} onValueChange={(v) => { setSort(v); setPage(1); }}>
              <SelectTrigger aria-label="Sort"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="budget_asc">Budget: low → high</SelectItem>
                <SelectItem value="budget_desc">Budget: high → low</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {isManager ? (
            <div className="space-y-1">
              <Label>Staff member</Label>
              <Select value={staffId || undefined} onValueChange={(v) => { setStaffId(v); setPage(1); }}>
                <SelectTrigger aria-label="Staff"><SelectValue placeholder="All staff" /></SelectTrigger>
                <SelectContent>
                  {staffList.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {me?.role === "ADMIN" ? (
            <div className="flex items-end space-y-1">
              <label className="flex h-10 items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} className="h-4 w-4 accent-[var(--primary)]" />
                Show archived
              </label>
            </div>
          ) : null}
          <div className="flex items-end">
            <Button variant="ghost" onClick={resetFilters}>Reset filters</Button>
          </div>
        </CardContent>
      </Card>

      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      {/* desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Client ID</th>
              <th className="px-3 py-2.5 font-semibold">Name</th>
              <th className="px-3 py-2.5 font-semibold">Phone</th>
              <th className="px-3 py-2.5 font-semibold">Requirement</th>
              <th className="px-3 py-2.5 font-semibold">Location</th>
              <th className="px-3 py-2.5 font-semibold">Budget</th>
              <th className="px-3 py-2.5 font-semibold">Added</th>
              <th className="px-3 py-2.5 font-semibold">Staff</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Next F/U</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}><td colSpan={11} className="px-3 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                ))
              : rows.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-3 py-2.5">
                      <Link href={`/clients/clients/${r.client.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">
                        {r.client.code}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/clients/clients/${r.client.id}`} className="font-medium text-foreground hover:underline">
                        {r.client.name}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{r.client.phoneDisplay}</td>
                    <td className="max-w-[220px] px-3 py-2.5">
                      <p className="truncate text-foreground">{r.summary}</p>
                      <p className="text-xs text-muted-foreground">{r.category.name}</p>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      {[r.society?.name, r.phase?.name, r.block?.name].filter(Boolean).join(", ") || r.locationText || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-foreground">
                      {r.budgetMax ? formatPKR(r.budgetMax, r.category.slug.includes("rent") || r.category.slug.includes("halls") || r.category.slug === "apartments" || r.category.slug === "studio-rooms") : r.budgetMin ? `from ${formatPKR(r.budgetMin)}` : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{fmtKarachiDate(r.createdAt)}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.assignedStaff.name}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                      {r.nextFollowUp ? (
                        <span className="font-medium text-primary">{dueLabel(r.nextFollowUp.dueAt)}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button asChild variant="ghost" size="sm" className="h-8 px-2">
                          <a href={`tel:+${r.client.phone}`} aria-label={`Call ${r.client.name}`}>Call</a>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="h-8 px-2">
                          <a href={`https://wa.me/${r.client.phone}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.client.name}`}>WhatsApp</a>
                        </Button>
                        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => setFuTarget(r)}>Follow-up</Button>
                      </div>
                    </td>
                  </tr>
                ))}
            {!loading && rows.length === 0 ? (
              <tr><td colSpan={11} className="px-3 py-8 text-center text-sm text-muted-foreground">
                No records match — adjust the filters or add a new client.
              </td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* mobile cards */}
      <div className="space-y-3 md:hidden">
        {loading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
          : rows.map((r) => (
              <Card key={r.id} className="border-border">
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{r.client.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{r.client.code} · {r.client.phoneDisplay}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-sm text-foreground">{r.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.category.name} · {[r.society?.name, r.phase?.name, r.block?.name].filter(Boolean).join(", ") || r.locationText || "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Added {fmtKarachi(r.createdAt)} · {r.assignedStaff.name}
                    {r.nextFollowUp ? ` · ${dueLabel(r.nextFollowUp.dueAt)}` : ""}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Button asChild size="sm" variant="outline"><a href={`tel:+${r.client.phone}`}>Call</a></Button>
                    <Button asChild size="sm" variant="outline"><a href={`https://wa.me/${r.client.phone}`} target="_blank" rel="noreferrer">WhatsApp</a></Button>
                    <Button size="sm" variant="outline" onClick={() => setFuTarget(r)}>Follow-up</Button>
                    <Button asChild size="sm" variant="ghost"><Link href={`/clients/clients/${r.client.id}`}>Details</Link></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
        {!loading && rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No records match.</p>
        ) : null}
      </div>

      {/* pagination */}
      {pages > 1 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">Page {page} of {pages} · {total} records</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>Next</Button>
          </div>
        </div>
      ) : null}

      {lookups ? (
        <AddClientDialog
          open={addOpen}
          onClose={() => { setAddOpen(false); router.replace("/clients/records"); }}
          lookups={lookups}
          presetCategorySlug={preset}
          onSaved={() => load()}
        />
      ) : null}

      <FollowUpDialog
        open={Boolean(fuTarget)}
        onClose={() => setFuTarget(null)}
        requirementId={fuTarget?.id || ""}
        clientName={fuTarget?.client.name}
        onSaved={() => load()}
      />
    </div>
  );
}

export default function RecordsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <RecordsInner />
    </Suspense>
  );
}
