"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { dueLabel, fmtKarachi } from "@/lib/clients/time";
import { whatsappLinkSafe } from "@/components/clients/links";
import type { FollowUpItem } from "@/lib/clients/types";

/**
 * Follow-ups page (spec §8): overdue + upcoming lists; mark complete with an
 * optional next date, or reschedule. In-dashboard reminders only (first
 * release) — external messages are a separate consented setup.
 */
export default function FollowUpsPage() {
  const [view, setView] = useState<"overdue" | "upcoming" | "all">("overdue");
  const [rows, setRows] = useState<FollowUpItem[] | null>(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  // complete dialog state
  const [completing, setCompleting] = useState<FollowUpItem | null>(null);
  const [nextDue, setNextDue] = useState("");
  const [nextNote, setNextNote] = useState("");

  const load = useCallback(async () => {
    setRows(null);
    setError("");
    try {
      const res = await fetch(`/api/clients/followups?view=${view}&days=14`);
      if (!res.ok) {
        setError("Could not load follow-ups");
        setRows([]);
        return;
      }
      const data = (await res.json()) as { rows: FollowUpItem[] };
      setRows(data.rows);
    } catch {
      setError("Network error — please try again");
      setRows([]);
    }
  }, [view]);

  useEffect(() => {
    load();
  }, [load]);

  async function complete(withNext: boolean) {
    if (!completing) return;
    setBusyId(completing.id);
    try {
      const res = await fetch(`/api/clients/followups/${completing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          withNext && nextDue
            ? { completed: true, nextDueAt: nextDue, nextNote: nextNote || undefined }
            : { completed: true }
        ),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) setError(d.error || "Could not complete the follow-up");
      setCompleting(null);
      setNextDue("");
      setNextNote("");
      await load();
    } finally {
      setBusyId("");
    }
  }

  async function reschedule(item: FollowUpItem, dueAt: string) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/clients/followups/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dueAt }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) setError(d.error || "Could not reschedule");
      await load();
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">Follow-ups</h1>
        <p className="text-sm text-muted-foreground">Keep every client warm — nothing is forgotten.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["overdue", "upcoming", "all"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              view === v ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {v === "overdue" ? "Overdue" : v === "upcoming" ? "Upcoming (14 days)" : "All open"}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      {rows === null ? (
        <div className="space-y-3">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ) : rows.length === 0 ? (
        <Card className="border-border">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {view === "overdue" ? "Nothing overdue — great work." : "No open follow-ups in this view."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((f) => (
            <Card key={f.id} className="border-border">
              <CardHeader className="flex-row items-start justify-between gap-2 pb-1">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    <Link href={`/clients/clients/${f.client.id}`} className="text-foreground hover:underline">
                      {f.client.name}
                    </Link>{" "}
                    <span className="font-mono text-[11px] font-normal text-muted-foreground">({f.client.code})</span>
                  </CardTitle>
                  <p className="mt-0.5 text-xs text-muted-foreground">{f.requirementSummary} · {f.category.name}</p>
                </div>
                <Badge variant="outline" className={view === "overdue" ? "border-destructive/40 text-destructive" : "border-primary/40 text-primary"}>
                  {dueLabel(f.dueAt)}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <p className="text-sm text-foreground">{f.note}{f.outcome ? <span className="text-muted-foreground"> · {f.outcome}</span> : null}</p>
                <p className="text-[11px] text-muted-foreground">
                  Scheduled {fmtKarachi(f.dueAt)} · logged by {f.createdBy.name}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => { setCompleting(f); setNextDue(""); setNextNote(""); }} disabled={busyId === f.id}>
                    Mark complete
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const when = window.prompt("New follow-up date and time (YYYY-MM-DD HH:MM)", "");
                      if (!when) return;
                      const iso = new Date(when.replace(" ", "T") + ":00").toISOString();
                      if (!Number.isNaN(new Date(iso).getTime())) void reschedule(f, iso);
                    }}
                    disabled={busyId === f.id}
                  >
                    Reschedule
                  </Button>
                  <Button asChild size="sm" variant="outline"><a href={`tel:+${f.client.phone}`}>Call</a></Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={whatsappLinkSafe(f.client.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(completing)} onOpenChange={(v) => (!v ? setCompleting(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark follow-up complete</DialogTitle>
            <DialogDescription>
              Optionally schedule the next follow-up in the same step.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="next-due">Next follow-up (optional)</Label>
              <Input id="next-due" type="datetime-local" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="next-note">Note for the next follow-up (optional)</Label>
              <Input id="next-note" value={nextNote} onChange={(e) => setNextNote(e.target.value)} placeholder="e.g. confirm plot visit" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCompleting(null)}>Cancel</Button>
              <Button variant="secondary" onClick={() => void complete(false)} disabled={busyId !== ""}>
                Complete only
              </Button>
              <Button onClick={() => void complete(true)} disabled={busyId !== "" || !nextDue}>
                Complete + schedule
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
