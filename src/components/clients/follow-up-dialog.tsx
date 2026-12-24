"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Add Follow-up dialog (spec §8): note + outcome + optional next due
 * date/time. Server stamps the entry time and staff member — history is
 * append-only, nothing is ever erased.
 */
export function FollowUpDialog({
  open,
  onClose,
  requirementId,
  clientName,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  requirementId: string;
  clientName?: string;
  onSaved?: () => void;
}) {
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setNote("");
    setOutcome("");
    setDueAt("");
    setError("");
  }

  async function submit() {
    if (busy) return;
    if (!note.trim()) {
      setError("Please write a short note about this interaction");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/clients/requirements/${requirementId}/followups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note, outcome, dueAt: dueAt || null }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not add the follow-up");
        setBusy(false);
        return;
      }
      reset();
      onClose();
      onSaved?.();
    } catch {
      setError("Network error — please try again");
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add follow-up {clientName ? `— ${clientName}` : ""}</DialogTitle>
          <DialogDescription>
            A repeat visit or phone call adds a note — previous requirements and notes are preserved.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="fu-note">What happened? *</Label>
            <Textarea id="fu-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Called client; budget increased to 180 Lakh" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fu-outcome">Outcome (optional)</Label>
            <Input id="fu-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}
              placeholder="e.g. Interested, will visit office on Sunday" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fu-due">Next follow-up date (optional)</Label>
            <Input id="fu-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button onClick={submit} disabled={busy || !note.trim()}>
              {busy ? "Saving…" : "Save follow-up"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
