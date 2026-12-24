"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Tabs, TabsContent, TabsList, TabsTrigger,
} from "@/components/ui/tabs";
import { fmtKarachi } from "@/lib/clients/time";
import { REQ_STATUSES, STATUS_LABEL } from "@/lib/clients/types";
import type { AdminOverview, AuditRow, Lookups, MeInfo, StaffRow } from "@/lib/clients/types";

/**
 * Department Administrator dashboard (spec §10): overview stats, staff
 * account management (create / deactivate / reset / grants), category &
 * location management (no code changes), audit trail and CSV export.
 */
export default function AdminPage() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    fetch("/api/clients/auth/me")
      .then(async (r) => {
        if (!r.ok) return;
        const m = (await r.json()) as MeInfo;
        setMe(m);
        if (m.role !== "ADMIN") setDenied(true);
      })
      .catch(() => setDenied(true));
  }, []);

  if (denied) {
    return (
      <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
        Administrator access required. Ask the department administrator for access.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">Administration</h1>
        <p className="text-sm text-muted-foreground">Accounts, locations, activity and exports</p>
      </div>
      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="staff">Staff accounts</TabsTrigger>
          <TabsTrigger value="locations">Categories &amp; locations</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
          <TabsTrigger value="export">Export CSV</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><OverviewTab /></TabsContent>
        <TabsContent value="staff"><StaffTab selfId={me?.id || ""} /></TabsContent>
        <TabsContent value="locations"><LocationsTab /></TabsContent>
        <TabsContent value="audit"><AuditTab /></TabsContent>
        <TabsContent value="export"><ExportTab /></TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------- overview ---------------- */

function OverviewTab() {
  const [data, setData] = useState<AdminOverview | null>(null);
  useEffect(() => {
    fetch("/api/clients/admin/overview")
      .then(async (r) => (r.ok ? setData((await r.json()) as AdminOverview) : undefined))
      .catch(() => undefined);
  }, []);

  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;

  const stats = [
    { label: "Total clients", value: data.totalClients },
    { label: "Archived clients", value: data.archivedClients },
    { label: "Active requirements", value: data.activeRequirements },
    { label: "New entries today", value: data.newToday },
    { label: "Active staff", value: data.activeStaff },
    { label: "Overdue follow-ups", value: data.overdueFollowUps },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <Card key={s.label} className="border-border">
            <CardContent className="p-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Requirements by category</CardTitle></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {data.categoryCounts.map((c) => (
            <div key={c.name} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">
              <span className="text-muted-foreground">{c.name}</span>
              <span className="font-semibold text-foreground">{c.count}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Staff activity</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Staff</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Records created</th>
                <th className="px-3 py-2 font-semibold">Follow-ups</th>
                <th className="px-3 py-2 font-semibold">Last login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {data.staffActivity.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-medium text-foreground">{s.name}</td>
                  <td className="px-3 py-2"><Badge variant="outline">{s.role}</Badge></td>
                  <td className="px-3 py-2">
                    {s.active ? (
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Active</Badge>
                    ) : (
                      <Badge variant="outline" className="bg-red-500/10 text-red-700 dark:text-red-300">Deactivated</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-foreground">{s.records}</td>
                  <td className="px-3 py-2 text-foreground">{s.followUps}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{s.lastLoginAt ? fmtKarachi(s.lastLoginAt) : "never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------- staff accounts ---------------- */

function StaffTab({ selfId }: { selfId: string }) {
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [error, setError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [tempPw, setTempPw] = useState<{ name: string; loginId: string; password: string } | null>(null);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/clients/admin/staff");
      if (!res.ok) {
        setError("Could not load staff");
        return;
      }
      const data = (await res.json()) as { staff: StaffRow[] };
      setStaff(data.staff);
    } catch {
      setError("Network error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(id: string, payload: Record<string, unknown>) {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(`/api/clients/admin/staff/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { error?: string; tempPassword?: string };
      if (!res.ok) {
        setError(d.error || "Update failed");
        return null;
      }
      const row = staff?.find((s) => s.id === id);
      if (d.tempPassword && row) {
        setTempPw({ name: row.name, loginId: row.loginId, password: d.tempPassword });
      }
      await load();
      return d;
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Create accounts, reset passwords, grant team-wide read / edit. Passwords are never shown again.</p>
        <Button onClick={() => setAddOpen(true)}>+ Add staff account</Button>
      </div>
      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Name</th>
              <th className="px-3 py-2.5 font-semibold">Login ID</th>
              <th className="px-3 py-2.5 font-semibold">Role</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Team read</th>
              <th className="px-3 py-2.5 font-semibold">Edit any</th>
              <th className="px-3 py-2.5 font-semibold">Last login</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {staff === null ? (
              <tr><td colSpan={8} className="px-3 py-4"><Skeleton className="h-8 w-full" /></td></tr>
            ) : (
              staff.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2.5 font-medium text-foreground">{s.name}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{s.loginId}</td>
                  <td className="px-3 py-2.5">
                    <Select value={s.role} onValueChange={(v) => void patch(s.id, { role: v })} disabled={busyId === s.id || s.id === selfId}>
                      <SelectTrigger className="h-8 w-[100px]" aria-label={`Role for ${s.name}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="STAFF">Staff</SelectItem>
                        <SelectItem value="ADMIN">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-3 py-2.5">
                    {s.active ? (
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Active</Badge>
                    ) : (
                      <Badge variant="outline" className="bg-red-500/10 text-red-700 dark:text-red-300">Deactivated</Badge>
                    )}
                    {s.mustChangePassword ? <Badge variant="outline" className="ml-1 text-[10px]">temp pw</Badge> : null}
                  </td>
                  <td className="px-3 py-2.5">
                    <Switch checked={s.readAll} onCheckedChange={(v) => void patch(s.id, { readAll: v })} disabled={busyId === s.id} aria-label={`Team-wide read for ${s.name}`} />
                  </td>
                  <td className="px-3 py-2.5">
                    <Switch checked={s.editAll} onCheckedChange={(v) => void patch(s.id, { editAll: v })} disabled={busyId === s.id} aria-label={`Edit-any for ${s.name}`} />
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">{s.lastLoginAt ? fmtKarachi(s.lastLoginAt) : "never"}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-2">
                      {s.active ? (
                        <Button size="sm" variant="outline" disabled={busyId === s.id || s.id === selfId}
                          onClick={() => void patch(s.id, { deactivate: true })}>
                          Deactivate
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" disabled={busyId === s.id} onClick={() => void patch(s.id, { activate: true })}>
                          Activate
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" disabled={busyId === s.id}
                        onClick={() => void patch(s.id, { resetPassword: true })}>
                        Reset password
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <AddStaffDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(t) => { setAddOpen(false); setTempPw(t); load(); }}
      />

      <Dialog open={Boolean(tempPw)} onOpenChange={(v) => (!v ? setTempPw(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>One-time temporary password</DialogTitle>
            <DialogDescription>
              Share this with <strong>{tempPw?.name}</strong> ({tempPw?.loginId}) now — it is shown only this
              once and stored as a hash. They must set a personal password at first login.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
            <p className="select-all font-mono text-lg font-bold tracking-wide text-foreground">{tempPw?.password}</p>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => {
              if (tempPw) void navigator.clipboard?.writeText(tempPw.password).catch(() => undefined);
            }}>
              Copy password
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddStaffDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (t: { name: string; loginId: string; password: string }) => void;
}) {
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [role, setRole] = useState("STAFF");
  const [password, setPassword] = useState("");
  const [useOwn, setUseOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/clients/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, loginId, role, password: useOwn && password ? password : undefined }),
      });
      const d = (await res.json()) as { error?: string; tempPassword?: string };
      if (!res.ok) {
        setError(d.error || "Could not create the account");
        setBusy(false);
        return;
      }
      onCreated({ name, loginId, password: d.tempPassword || password });
      setName(""); setLoginId(""); setRole("STAFF"); setPassword(""); setUseOwn(false);
      setBusy(false);
    } catch {
      setError("Network error — please try again");
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add staff account</DialogTitle>
          <DialogDescription>
            A temporary password is generated automatically (or type one). Staff change it at first login.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="st-name">Full name *</Label>
            <Input id="st-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ahmed Raza" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-login">Login ID *</Label>
            <Input id="st-login" value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder="e.g. ahmed (or ahmed@…)" />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="STAFF">Staff — own records only</SelectItem>
                <SelectItem value="ADMIN">Administrator — all records + accounts</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={useOwn} onChange={(e) => setUseOwn(e.target.checked)} className="h-4 w-4" />
            I will type the temporary password myself
          </label>
          {useOwn ? (
            <div className="space-y-1.5">
              <Label htmlFor="st-pw">Temporary password (min 8 chars)</Label>
              <Input id="st-pw" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          ) : null}
          {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button onClick={submit} disabled={busy || name.trim().length < 2 || loginId.trim().length < 3}>
              {busy ? "Creating…" : "Create account"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- categories & locations ---------------- */

function LocationsTab() {
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/clients/lookups");
      if (res.ok) setLookups((await res.json()) as Lookups);
    } catch {
      setError("Network error");
    }
  }, []);

  useEffect(() => {
    // deferred one tick — keeps setState out of the synchronous effect path
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function create(payload: Record<string, unknown>) {
    setError("");
    try {
      const res = await fetch("/api/clients/admin/lookups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) setError(d.error || "Could not create");
      await load();
    } catch {
      setError("Network error");
    }
  }

  async function patch(payload: Record<string, unknown>) {
    setError("");
    try {
      const res = await fetch("/api/clients/admin/lookups", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) setError(d.error || "Could not update");
      await load();
    } catch {
      setError("Network error");
    }
  }

  if (!lookups) return <Skeleton className="h-64 w-full rounded-xl" />;

  return (
    <div className="space-y-5">
      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      {/* categories */}
      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Requirement categories</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {lookups.categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-foreground">{c.name} <span className="font-mono text-[11px] text-muted-foreground">({c.slug})</span></span>
                <span className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">{c.active ? "active" : "inactive"}</span>
                  <Switch checked={c.active} onCheckedChange={(v) => void patch({ type: "category", id: c.id, active: v })} aria-label={`Toggle ${c.name}`} />
                </span>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const input = (e.currentTarget.elements.namedItem("catName") as HTMLInputElement).value;
              if (input.trim().length >= 3) void create({ type: "category", name: input.trim() });
              e.currentTarget.reset();
            }}
          >
            <Input name="catName" placeholder="New category name, e.g. Farm Houses" className="max-w-xs" />
            <Button type="submit" variant="outline">Add category</Button>
          </form>
        </CardContent>
      </Card>

      {/* societies */}
      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Societies</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {lookups.societies.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-foreground">{s.name} <span className="text-[11px] text-muted-foreground">1 Marla = {s.marlaSqft} sqft</span></span>
                <span className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => {
                    const v = window.prompt(`Marla sqft rule for ${s.name}`, String(s.marlaSqft));
                    if (v && Number(v) > 0) void patch({ type: "society", id: s.id, marlaSqft: Number(v) });
                  }}>Edit rule</Button>
                  <Switch checked={s.active} onCheckedChange={(v) => void patch({ type: "society", id: s.id, active: v })} aria-label={`Toggle ${s.name}`} />
                </span>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const input = (e.currentTarget.elements.namedItem("socName") as HTMLInputElement).value;
              if (input.trim().length >= 2) void create({ type: "society", name: input.trim() });
              e.currentTarget.reset();
            }}
          >
            <Input name="socName" placeholder="New society, e.g. Excise and Taxation Housing Society" className="max-w-xs" />
            <Button type="submit" variant="outline">Add society</Button>
          </form>
        </CardContent>
      </Card>

      {/* phases */}
      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Phases</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {lookups.phases.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-foreground">
                  {lookups.societies.find((s) => s.id === p.societyId)?.name} — {p.name}
                </span>
                <Switch checked={p.active} onCheckedChange={(v) => void patch({ type: "phase", id: p.id, active: v })} aria-label={`Toggle ${p.name}`} />
              </li>
            ))}
          </ul>
          <PhaseForm lookups={lookups} onSubmit={create} />
        </CardContent>
      </Card>

      {/* blocks */}
      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Blocks</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border/60 p-2 text-sm">
            {lookups.blocks.map((b) => {
              const phase = lookups.phases.find((p) => p.id === b.phaseId);
              const society = lookups.societies.find((s) => s.id === phase?.societyId);
              return (
                <li key={b.id} className="flex items-center justify-between gap-3 px-2 py-1">
                  <span className="text-foreground">
                    {society?.name} — {phase?.name} — {b.name} <span className="text-[11px] text-muted-foreground">({b.kind.toLowerCase()})</span>
                  </span>
                  <Switch checked={b.active} onCheckedChange={(v) => void patch({ type: "block", id: b.id, active: v })} aria-label={`Toggle ${b.name}`} />
                </li>
              );
            })}
            {lookups.blocks.length === 0 ? <li className="px-2 py-2 text-muted-foreground">No blocks yet.</li> : null}
          </ul>
          <BlockForm lookups={lookups} onSubmit={create} />
        </CardContent>
      </Card>
    </div>
  );
}

function PhaseForm({ lookups, onSubmit }: { lookups: Lookups; onSubmit: (p: Record<string, unknown>) => Promise<void> }) {
  const [societyId, setSocietyId] = useState("");
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (societyId && name.trim().length >= 2) void onSubmit({ type: "phase", societyId, name: name.trim() }).then(() => setName(""));
      }}
    >
      <Select value={societyId || undefined} onValueChange={setSocietyId}>
        <SelectTrigger className="w-[220px]" aria-label="Society for new phase"><SelectValue placeholder="Society" /></SelectTrigger>
        <SelectContent>
          {lookups.societies.filter((s) => s.active).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New phase, e.g. Phase 5" className="max-w-[200px]" />
      <Button type="submit" variant="outline" disabled={!societyId || name.trim().length < 2}>Add phase</Button>
    </form>
  );
}

function BlockForm({ lookups, onSubmit }: { lookups: Lookups; onSubmit: (p: Record<string, unknown>) => Promise<void> }) {
  const [phaseId, setPhaseId] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"RESIDENTIAL" | "COMMERCIAL">("RESIDENTIAL");
  const phase = lookups.phases.find((p) => p.id === phaseId);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (phaseId && name.trim().length >= 1) void onSubmit({ type: "block", phaseId, name: name.trim(), kind }).then(() => setName(""));
      }}
    >
      <Select value={phaseId || undefined} onValueChange={setPhaseId}>
        <SelectTrigger className="w-[280px]" aria-label="Phase for new block"><SelectValue placeholder="Society — Phase" /></SelectTrigger>
        <SelectContent>
          {lookups.phases.filter((p) => p.active).map((p) => {
            const soc = lookups.societies.find((s) => s.id === p.societyId);
            return <SelectItem key={p.id} value={p.id}>{soc?.name} — {p.name}</SelectItem>;
          })}
        </SelectContent>
      </Select>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Block name, e.g. Block H" className="max-w-[150px]" />
      <Select value={kind} onValueChange={(v) => setKind(v as "RESIDENTIAL" | "COMMERCIAL")}>
        <SelectTrigger className="w-[150px]" aria-label="Block kind"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="RESIDENTIAL">Residential</SelectItem>
          <SelectItem value="COMMERCIAL">Commercial</SelectItem>
        </SelectContent>
      </Select>
      <Button type="submit" variant="outline" disabled={!phaseId || !name.trim()}>
        Add block{phase && phase.name === "Phase 1" ? "" : ""}
      </Button>
    </form>
  );
}

/* ---------------- audit log ---------------- */

function AuditTab() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    const t = setTimeout(async () => {
      const sp = new URLSearchParams({ page: String(page), size: "50" });
      if (action) sp.set("action", action);
      fetch(`/api/clients/admin/audit?${sp.toString()}`)
        .then(async (r) => {
          if (!r.ok) return { rows: [], total: 0 };
          return (await r.json()) as { rows: AuditRow[]; total: number };
        })
        .then((d) => {
          setRows(d.rows);
          setTotal(d.total);
        })
        .catch(() => setRows([]));
    }, 0);
    return () => clearTimeout(t);
  }, [action, page]);

  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="au-action" className="text-sm">Filter action</Label>
        <Select value={action || undefined} onValueChange={(v) => { setAction(v); setPage(1); }}>
          <SelectTrigger id="au-action" className="w-[240px]" aria-label="Audit action filter"><SelectValue placeholder="All actions" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="LOGIN">LOGIN</SelectItem>
            <SelectItem value="STAFF">STAFF…</SelectItem>
            <SelectItem value="CLIENT">CLIENT…</SelectItem>
            <SelectItem value="REQUIREMENT">REQUIREMENT…</SelectItem>
            <SelectItem value="FOLLOWUP">FOLLOWUP…</SelectItem>
            <SelectItem value="EXPORT">EXPORT</SelectItem>
            <SelectItem value="LOOKUP">LOOKUP…</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{total} entries</span>
      </div>

      <div className="max-h-[480px] overflow-y-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/95 text-left text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
            <tr>
              <th className="px-3 py-2 font-semibold">When</th>
              <th className="px-3 py-2 font-semibold">Who</th>
              <th className="px-3 py-2 font-semibold">Action</th>
              <th className="px-3 py-2 font-semibold">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows === null ? (
              <tr><td colSpan={4} className="px-3 py-4"><Skeleton className="h-8 w-full" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No audit entries.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{fmtKarachi(r.createdAt)}</td>
                  <td className="px-3 py-2 text-foreground">{r.actor.name}</td>
                  <td className="px-3 py-2"><span className="font-mono text-xs">{r.action}</span></td>
                  <td className="max-w-[420px] truncate px-3 py-2 text-xs text-muted-foreground" title={r.detail}>{r.detail}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Page {page} of {pages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------- CSV export ---------------- */

function ExportTab() {
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/clients/lookups").then(async (r) => (r.ok ? setLookups((await r.json()) as Lookups) : undefined)).catch(() => undefined);
  }, []);

  const query = useCallback(() => {
    const sp = new URLSearchParams({ size: "100" });
    if (category) sp.set("category", category);
    if (status) sp.set("status", status);
    if (dateFrom) sp.set("dateFrom", dateFrom);
    if (dateTo) sp.set("dateTo", dateTo);
    return sp.toString();
  }, [category, status, dateFrom, dateTo]);

  useEffect(() => {
    const sp = new URLSearchParams({ size: "5" });
    if (category) sp.set("category", category);
    if (status) sp.set("status", status);
    if (dateFrom) sp.set("dateFrom", dateFrom);
    if (dateTo) sp.set("dateTo", dateTo);
    const t = setTimeout(() => {
      fetch(`/api/clients/requirements?${sp.toString()}`)
        .then(async (r) => (r.ok ? (await r.json()) as { total: number } : { total: 0 }))
        .then((d) => setCount(d.total))
        .catch(() => setCount(null));
    }, 300);
    return () => clearTimeout(t);
  }, [category, status, dateFrom, dateTo]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Export client requirements (CSV)</CardTitle>
          <p className="text-xs text-muted-foreground">
            Administrators only. Every export is recorded in the audit log with the filters used.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Category</Label>
            <Select value={category || undefined} onValueChange={setCategory}>
              <SelectTrigger aria-label="Export category"><SelectValue placeholder="All categories" /></SelectTrigger>
              <SelectContent>
                {lookups?.categories.filter((c) => c.active).map((c) => <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={status || undefined} onValueChange={setStatus}>
              <SelectTrigger aria-label="Export status"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                {REQ_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Added from</Label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Added to</Label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <p className="text-sm text-muted-foreground">
              {count === null ? "Counting…" : `${count} record(s) will be exported.`}
            </p>
          </div>
          <div className="sm:col-span-2">
            <Button asChild className="min-h-[44px]">
              <a href={`/api/clients/admin/export?${query()}`}>Download CSV</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
