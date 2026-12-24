"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FollowUpDialog } from "@/components/clients/follow-up-dialog";
import { AddClientDialog } from "@/components/clients/add-client-dialog";
import { StatusBadge } from "@/components/clients/shell";
import { formatPKR } from "@/lib/format";
import { fmtKarachi, dueLabel } from "@/lib/clients/time";
import { fieldsForSlug } from "@/components/clients/fields";
import { REQ_STATUSES, STATUS_LABEL } from "@/lib/clients/types";
import type { FollowUpRow, Lookups, MeInfo, ReqStatus, RequirementRow } from "@/lib/clients/types";

interface ProfileData {
  client: {
    id: string; code: string; name: string; phone: string; phoneDisplay: string;
    altPhone?: string | null; altPhoneDisplay?: string | null; archived: boolean;
    createdAt: string; createdBy: { id: string; name: string };
  };
  requirements: (RequirementRow & { followUps: FollowUpRow[] })[];
  timeline: { at: string; kind: string; text: string; by: string }[];
  canEditClient: boolean;
}

/**
 * Client profile (spec §8): one client, every authorized requirement, the
 * full append-only interaction history and a merged chronological timeline.
 */
export default function ClientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [me, setMe] = useState<MeInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [fuFor, setFuFor] = useState<string | null>(null);
  const [fuName, setFuName] = useState("");
  const [editReq, setEditReq] = useState<RequirementRow | null>(null);
  const [addReqOpen, setAddReqOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [staffList, setStaffList] = useState<{ id: string; name: string; active: boolean }[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/clients/${id}`);
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Client not found or not in your permitted records");
        setData(null);
        return;
      }
      setData((await res.json()) as ProfileData);
      setError("");
    } catch {
      setError("Network error — please try again");
    }
  }, [id]);

  useEffect(() => {
    load();
    fetch("/api/clients/lookups").then(async (r) => (r.ok ? setLookups((await r.json()) as Lookups) : undefined)).catch(() => undefined);
    fetch("/api/clients/auth/me").then(async (r) => (r.ok ? setMe((await r.json()) as MeInfo) : undefined)).catch(() => undefined);
  }, [load]);

  useEffect(() => {
    if (me?.role === "ADMIN") {
      fetch("/api/clients/admin/staff")
        .then(async (r) => (r.ok ? (await r.json()) as { staff: { id: string; name: string; active: boolean }[] } : { staff: [] }))
        .then((d) => setStaffList(d.staff))
        .catch(() => undefined);
    }
  }, [me]);

  async function patchClient(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(d.error || "Update failed");
      } else {
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function patchRequirement(reqId: string, payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/requirements/${reqId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) setError(d.error || "Update failed");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        <Button asChild variant="outline"><Link href="/clients/records">Back to records</Link></Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  const c = data.client;
  const isAdmin = me?.role === "ADMIN";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm"><Link href="/clients/records">← Back to records</Link></Button>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setAddReqOpen(true)} className="min-h-[40px]">+ Add requirement</Button>
          {isAdmin ? (
            <>
              <Select value={c.archived ? undefined : ""} onValueChange={(v) => { if (v) void patchClient({ assignedStaffId: v }); }}>
                <SelectTrigger className="h-9 w-[170px]" aria-label="Reassign all requirements">
                  <SelectValue placeholder="Reassign to…" />
                </SelectTrigger>
                <SelectContent>
                  {staffList.filter((s) => s.active).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" variant={c.archived ? "outline" : "destructive"} onClick={() => setArchiveOpen(true)}>
                {c.archived ? "Restore client" : "Archive client"}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      {/* client identity */}
      <Card className="border-border">
        <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-foreground">{c.name}</h1>
              <Badge variant="outline" className="font-mono text-[11px]">{c.code}</Badge>
              {c.archived ? <Badge variant="outline" className="bg-red-500/10 text-red-700 dark:text-red-300">Archived</Badge> : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Phone: <a className="font-medium text-primary hover:underline" href={`tel:+${c.phone}`}>{c.phoneDisplay}</a>
              {c.altPhoneDisplay ? <> · Alt: <a className="text-primary hover:underline" href={`tel:+${c.altPhone}`}>{c.altPhoneDisplay}</a></> : null}
            </p>
            <p className="text-xs text-muted-foreground">
              Added {fmtKarachi(c.createdAt)} by {c.createdBy.name}
              {data.canEditClient && !c.archived ? (
                <>
                  {" · "}
                  <button className="text-primary hover:underline" onClick={() => {
                    const name = window.prompt("Client name", c.name);
                    if (name && name.trim().length >= 2) void patchClient({ name: name.trim() });
                  }}>
                    rename
                  </button>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm"><a href={`tel:+${c.phone}`}>Call</a></Button>
            <Button asChild variant="outline" size="sm"><a href={`https://wa.me/${c.phone}`} target="_blank" rel="noreferrer">WhatsApp</a></Button>
          </div>
        </CardContent>
      </Card>

      {/* requirements */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Property requirements ({data.requirements.length})
        </h2>
        {data.requirements.length === 0 ? (
          <Card className="border-border"><CardContent className="p-6 text-sm text-muted-foreground">
            No requirements visible to you for this client. Use “+ Add requirement” to record a new one.
          </CardContent></Card>
        ) : (
          data.requirements.map((r) => (
            <Card key={r.id} className="border-border">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{r.summary}</CardTitle>
                  <Badge variant="outline" className="text-[11px]">{r.category.name}</Badge>
                  <StatusBadge status={r.status} />
                </div>
                <div className="flex items-center gap-2">
                  <Select value={r.status} onValueChange={(v) => void patchRequirement(r.id, { status: v as ReqStatus })}>
                    <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Change status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {REQ_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" onClick={() => { setFuFor(r.id); setFuName(c.name); }}>Follow-up</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditReq(r)}>Edit</Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <Detail label="Location" value={[r.society?.name, r.phase?.name, r.block?.name].filter(Boolean).join(", ") || r.locationText || "—"} />
                  {r.sizeMarla ? <Detail label="Size" value={`${r.sizeMarla} Marla${r.sizeSqft ? ` · ${r.sizeSqft.toLocaleString()} sqft` : ""}`} /> : r.sizeSqft ? <Detail label="Size" value={`${r.sizeSqft.toLocaleString()} sqft`} /> : null}
                  {r.budgetMax ? <Detail label={r.category.slug === "houses-rent" || r.category.slug === "apartments" || r.category.slug === "studio-rooms" || r.category.slug === "commercial-halls" ? "Monthly budget" : "Budget"} value={r.budgetMin ? `${formatPKR(r.budgetMin)} – ${formatPKR(r.budgetMax)}` : formatPKR(r.budgetMax)} /> : null}
                  {r.details.corner ? <Detail label="Corner" value="Yes" /> : null}
                  {r.details.possession ? <Detail label="Possession" value={r.details.possession} /> : null}
                  {r.details.roadWidth ? <Detail label="Road width" value={r.details.roadWidth} /> : null}
                  {r.details.parking ? <Detail label="Parking" value={r.details.parking} /> : null}
                  {r.details.bedrooms ? <Detail label="Bedrooms" value={String(r.details.bedrooms)} /> : null}
                  {r.details.bathrooms ? <Detail label="Bathrooms" value={String(r.details.bathrooms)} /> : null}
                  {r.details.construction ? <Detail label="Construction" value={r.details.construction} /> : null}
                  {r.details.floor ? <Detail label="Floor" value={r.details.floor} /> : null}
                  {r.details.portion ? <Detail label="Floor / portion" value={r.details.portion} /> : null}
                  {r.details.furnishing ? <Detail label="Furnishing" value={r.details.furnishing} /> : null}
                  {r.details.intendedUse ? <Detail label="Intended use" value={r.details.intendedUse} /> : null}
                </div>
                {r.description ? <p className="text-sm text-muted-foreground">{r.description}</p> : null}
                <p className="text-xs text-muted-foreground">
                  Assigned to {r.assignedStaff.name} · created by {r.createdBy.name} · {fmtKarachi(r.createdAt)}
                </p>

                {/* follow-up history */}
                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Follow-up history ({r.followUps.length})
                  </p>
                  {r.followUps.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No follow-ups yet.</p>
                  ) : (
                    <ol className="space-y-2">
                      {r.followUps.map((f) => (
                        <li key={f.id} className="text-sm">
                          <p className="text-foreground">
                            {f.note}
                            {f.outcome ? <span className="text-muted-foreground"> · {f.outcome}</span> : null}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {fmtKarachi(f.createdAt)} · {f.createdBy.name}
                            {f.completedAt ? " · completed" : f.dueAt ? ` · ${dueLabel(f.dueAt)}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </section>

      {/* merged timeline */}
      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Client timeline (newest first)</CardTitle></CardHeader>
        <CardContent>
          {data.timeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">No history yet.</p>
          ) : (
            <ol className="relative space-y-3 border-l border-border pl-4">
              {data.timeline.slice(0, 30).map((t, i) => (
                <li key={`${t.at}-${i}`} className="relative">
                  <span aria-hidden="true" className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${t.kind === "requirement" ? "bg-primary" : "bg-muted-foreground/50"}`} />
                  <p className="text-sm text-foreground">{t.text}</p>
                  <p className="text-[11px] text-muted-foreground">{fmtKarachi(t.at)} · {t.by}</p>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <FollowUpDialog
        open={Boolean(fuFor)}
        onClose={() => setFuFor(null)}
        requirementId={fuFor || ""}
        clientName={fuName}
        onSaved={load}
      />

      {lookups ? (
        <AddClientDialog open={addReqOpen} onClose={() => setAddReqOpen(false)} lookups={lookups} onSaved={load} />
      ) : null}

      {editReq && lookups ? (
        <EditRequirementDialog
          key={editReq.id}
          req={editReq}
          lookups={lookups}
          onClose={() => setEditReq(null)}
          onSaved={async () => { setEditReq(null); await load(); }}
        />
      ) : null}

      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{c.archived ? "Restore this client?" : "Archive this client?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {c.archived
                ? "The client and all requirements become visible in the normal lists again."
                : "Archived clients disappear from normal lists and can be restored later by an administrator. Nothing is deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void patchClient({ archived: !c.archived }).then(() => {
                  if (!c.archived) router.push("/clients/records");
                });
              }}
            >
              {c.archived ? "Restore" : "Archive"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">{label}: </span>
      <span className="text-foreground">{value}</span>
    </p>
  );
}

/* ---------------- edit requirement dialog ---------------- */

function EditRequirementDialog({
  req,
  lookups,
  onClose,
  onSaved,
}: {
  req: RequirementRow;
  lookups: Lookups;
  onClose: () => void;
  onSaved: () => void;
}) {
  // state initialized from the row — the parent mounts this dialog with
  // key={requirement.id} so a fresh instance (fresh state) per requirement
  const [summary, setSummary] = useState(req.summary);
  const [description, setDescription] = useState(req.description);
  const [status, setStatus] = useState<ReqStatus>(req.status);
  const [societyId, setSocietyId] = useState(req.society?.id || "");
  const [phaseId, setPhaseId] = useState(req.phase?.id || "");
  const [blockId, setBlockId] = useState(req.block?.id || "");
  const [locationText, setLocationText] = useState(req.locationText);
  const [sizeMarla, setSizeMarla] = useState(req.sizeMarla ? String(req.sizeMarla) : "");
  const [sizeSqft, setSizeSqft] = useState(req.sizeSqft ? String(req.sizeSqft) : "");
  const [budgetMin, setBudgetMin] = useState(req.budgetMin ? String(req.budgetMin) : "");
  const [budgetMax, setBudgetMax] = useState(req.budgetMax ? String(req.budgetMax) : "");
  const [corner, setCorner] = useState(Boolean(req.details.corner));
  const [possession, setPossession] = useState(req.details.possession || "");
  const [roadWidth, setRoadWidth] = useState(req.details.roadWidth || "");
  const [parking, setParking] = useState(req.details.parking || "");
  const [bedrooms, setBedrooms] = useState(req.details.bedrooms ? String(req.details.bedrooms) : "");
  const [bathrooms, setBathrooms] = useState(req.details.bathrooms ? String(req.details.bathrooms) : "");
  const [construction, setConstruction] = useState(req.details.construction || "");
  const [floor, setFloor] = useState(req.details.floor || "");
  const [portion, setPortion] = useState(req.details.portion || "");
  const [furnishing, setFurnishing] = useState(req.details.furnishing || "");
  const [intendedUse, setIntendedUse] = useState(req.details.intendedUse || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const fields = fieldsForSlug(req.category.slug);
  const phases = lookups.phases.filter((p) => p.societyId === societyId && p.active);
  const blocks = lookups.blocks.filter((b) => b.phaseId === phaseId && b.active);

  async function save() {
    setBusy(true);
    setError("");
    const details: Record<string, unknown> = { ...(req?.details || {}) };
    if (fields.corner) details.corner = corner;
    if (fields.possession) details.possession = possession;
    if (fields.roadWidth) details.roadWidth = roadWidth;
    if (fields.parking) details.parking = parking;
    if (fields.bedrooms) details.bedrooms = bedrooms ? Number(bedrooms) : undefined;
    if (fields.bathrooms) details.bathrooms = bathrooms ? Number(bathrooms) : undefined;
    if (fields.construction) details.construction = construction;
    if (fields.floor) details.floor = floor;
    if (fields.portion) details.portion = portion;
    if (fields.furnishing) details.furnishing = furnishing;
    if (fields.intendedUse) details.intendedUse = intendedUse;
    try {
      const res = await fetch(`/api/clients/requirements/${req.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary, description, status,
          societyId: societyId || null, phaseId: phaseId || null, blockId: blockId || null,
          locationText,
          sizeMarla: sizeMarla || null, sizeSqft: sizeSqft || null,
          budgetMin: budgetMin || null, budgetMax: budgetMax || null,
          details,
        }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(d.error || "Could not save changes");
        setBusy(false);
        return;
      }
      setBusy(false);
      onSaved();
    } catch {
      setError("Network error — please try again");
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit requirement</DialogTitle>
          <DialogDescription>History is preserved — edits are recorded in the audit trail.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="er-summary">Summary *</Label>
            <Input id="er-summary" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ReqStatus)}>
              <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                {REQ_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Society</Label>
            <Select value={societyId || undefined} onValueChange={(v) => { setSocietyId(v); setPhaseId(""); setBlockId(""); }}>
              <SelectTrigger aria-label="Society"><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                {lookups.societies.filter((s) => s.active).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Phase</Label>
            <Select value={phaseId || undefined} onValueChange={(v) => { setPhaseId(v); setBlockId(""); }} disabled={!societyId}>
              <SelectTrigger aria-label="Phase"><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{phases.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Block</Label>
            <Select value={blockId || undefined} onValueChange={setBlockId} disabled={!phaseId || blocks.length === 0}>
              <SelectTrigger aria-label="Block"><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>{blocks.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="er-loc">Other location</Label>
            <Input id="er-loc" value={locationText} onChange={(e) => setLocationText(e.target.value)} disabled={Boolean(societyId)} />
          </div>
          {fields.sizeMarla ? (
            <div className="space-y-1.5"><Label htmlFor="er-marla">Size (Marla)</Label>
              <Input id="er-marla" type="number" min="0" step="0.5" value={sizeMarla} onChange={(e) => setSizeMarla(e.target.value)} /></div>
          ) : null}
          {fields.sizeSqft ? (
            <div className="space-y-1.5"><Label htmlFor="er-sqft">Size (sq ft)</Label>
              <Input id="er-sqft" type="number" min="0" value={sizeSqft} onChange={(e) => setSizeSqft(e.target.value)} /></div>
          ) : null}
          {fields.rent ? (
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="er-bmax">Monthly budget (PKR)</Label>
              <Input id="er-bmax" type="number" min="0" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} /></div>
          ) : (
            <>
              <div className="space-y-1.5"><Label htmlFor="er-bmin">Budget from (PKR)</Label>
                <Input id="er-bmin" type="number" min="0" value={budgetMin} onChange={(e) => setBudgetMin(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="er-bmax">Budget to (PKR)</Label>
                <Input id="er-bmax" type="number" min="0" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} /></div>
            </>
          )}
          {fields.bedrooms ? (
            <div className="space-y-1.5"><Label>Bedrooms</Label>
              <Input type="number" min="0" value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} /></div>
          ) : null}
          {fields.bathrooms ? (
            <div className="space-y-1.5"><Label>Bathrooms</Label>
              <Input type="number" min="0" value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} /></div>
          ) : null}
          {fields.corner ? (
            <label className="flex items-center gap-2 pt-5 text-sm text-foreground">
              <input type="checkbox" checked={corner} onChange={(e) => setCorner(e.target.checked)} className="h-4 w-4" />
              Corner preference
            </label>
          ) : null}
          {fields.possession ? (
            <div className="space-y-1.5"><Label>Possession</Label>
              <Select value={possession || undefined} onValueChange={setPossession}>
                <SelectTrigger aria-label="Possession"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ready for Possession">Ready for Possession</SelectItem>
                  <SelectItem value="After Transfer">After Transfer</SelectItem>
                  <SelectItem value="Flexible">Flexible</SelectItem>
                </SelectContent>
              </Select></div>
          ) : null}
          {fields.roadWidth ? (
            <div className="space-y-1.5"><Label>Road width</Label>
              <Input value={roadWidth} onChange={(e) => setRoadWidth(e.target.value)} /></div>
          ) : null}
          {fields.parking ? (
            <div className="space-y-1.5"><Label>Parking</Label>
              <Select value={parking || undefined} onValueChange={setParking}>
                <SelectTrigger aria-label="Parking"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Parking Required">Parking Required</SelectItem>
                  <SelectItem value="Street Parking">Street Parking</SelectItem>
                  <SelectItem value="Not Needed">Not Needed</SelectItem>
                </SelectContent>
              </Select></div>
          ) : null}
          {fields.construction ? (
            <div className="space-y-1.5"><Label>Construction status</Label>
              <Select value={construction || undefined} onValueChange={setConstruction}>
                <SelectTrigger aria-label="Construction"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Brand New">Brand New</SelectItem>
                  <SelectItem value="Under Construction">Under Construction</SelectItem>
                  <SelectItem value="Resale">Resale</SelectItem>
                </SelectContent>
              </Select></div>
          ) : null}
          {fields.floor ? (
            <div className="space-y-1.5"><Label>Floor</Label>
              <Input value={floor} onChange={(e) => setFloor(e.target.value)} /></div>
          ) : null}
          {fields.portion ? (
            <div className="space-y-1.5"><Label>Floor / portion</Label>
              <Input value={portion} onChange={(e) => setPortion(e.target.value)} /></div>
          ) : null}
          {fields.furnishing ? (
            <div className="space-y-1.5"><Label>Furnishing</Label>
              <Select value={furnishing || undefined} onValueChange={setFurnishing}>
                <SelectTrigger aria-label="Furnishing"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Unfurnished">Unfurnished</SelectItem>
                  <SelectItem value="Semi Furnished">Semi Furnished</SelectItem>
                  <SelectItem value="Furnished">Furnished</SelectItem>
                </SelectContent>
              </Select></div>
          ) : null}
          {fields.intendedUse ? (
            <div className="space-y-1.5"><Label>Intended use</Label>
              <Input value={intendedUse} onChange={(e) => setIntendedUse(e.target.value)} /></div>
          ) : null}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="er-desc">Description</Label>
            <Textarea id="er-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive sm:col-span-2">{error}</p>
          ) : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy || summary.trim().length < 3}>{busy ? "Saving…" : "Save changes"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
