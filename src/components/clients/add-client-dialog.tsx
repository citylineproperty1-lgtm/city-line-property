"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { fieldsForSlug, buildDetails, POSSESSION_OPTIONS, ROAD_WIDTHS_PLACEHOLDER } from "@/components/clients/fields";
import { formatPKR, pkrInWords } from "@/lib/format";
import type { Lookups, ReqStatus } from "@/lib/clients/types";

/**
 * Add New Client dialog (spec §5): client identity + category-driven
 * requirement fields. Required: name, phone, category, summary. On save the
 * server validates, assigns the unique CLPC-#### ID and records the server
 * timestamp + logged-in staff — never manual dates (spec §5).
 * Duplicate phone → warning with "add to existing client" option.
 */

export interface AddClientDialogProps {
  open: boolean;
  onClose: () => void;
  lookups: Lookups;
  /** called after a successful save with the new client id */
  onSaved?: (clientId: string) => void;
  /** preselect a category (dashboard tile click) */
  presetCategorySlug?: string;
}

const emptyExtra = {
  corner: false,
  possession: "",
  roadWidth: "",
  parking: "",
  bedrooms: "",
  bathrooms: "",
  construction: "",
  floor: "",
  portion: "",
  furnishing: "",
  intendedUse: "",
};

export function AddClientDialog({ open, onClose, lookups, onSaved, presetCategorySlug }: AddClientDialogProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [societyId, setSocietyId] = useState("");
  const [phaseId, setPhaseId] = useState("");
  const [blockId, setBlockId] = useState("");
  const [locationText, setLocationText] = useState("");
  const [sizeMarla, setSizeMarla] = useState("");
  const [sizeSqft, setSizeSqft] = useState("");
  const [sizeSqftTouched, setSizeSqftTouched] = useState(false);
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [extra, setExtra] = useState({ ...emptyExtra });
  const [followUpDate, setFollowUpDate] = useState("");
  const [status, setStatus] = useState<ReqStatus>("NEW");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // duplicate warning dialog state
  const [dupMatches, setDupMatches] = useState<{ id: string; code: string; name: string; phoneDisplay: string; requirements: number }[] | null>(null);

  const category = lookups.categories.find((c) => c.slug === categorySlug);
  const fields = useMemo(() => (categorySlug ? fieldsForSlug(categorySlug) : null), [categorySlug]);
  const society = lookups.societies.find((s) => s.id === societyId);
  const phases = lookups.phases.filter((p) => p.societyId === societyId && p.active);
  const blocks = lookups.blocks.filter((b) => b.phaseId === phaseId && b.active && b.kind === "RESIDENTIAL");

  // preset category from dashboard tiles — adjusted during render (React's
  // "derive state from props" pattern; no effect needed)
  const [lastPreset, setLastPreset] = useState<string | undefined>(undefined);
  if (open && presetCategorySlug && presetCategorySlug !== lastPreset) {
    setLastPreset(presetCategorySlug);
    setCategorySlug(presetCategorySlug);
  }

  // auto sqft from marla × society rule — derived during render until the
  // user manually overrides the sqft field
  const autoSqft =
    !sizeSqftTouched && sizeMarla && society
      ? (() => {
          const v = Math.round(Number(sizeMarla) * society.marlaSqft);
          return Number.isFinite(v) && v > 0 ? String(v) : "";
        })()
      : sizeSqft;
  const effectiveSqft = sizeSqftTouched ? sizeSqft : autoSqft;

  function reset() {
    setName(""); setPhone(""); setAltPhone(""); setCategorySlug(""); setSummary(""); setDescription("");
    setSocietyId(""); setPhaseId(""); setBlockId(""); setLocationText("");
    setSizeMarla(""); setSizeSqft(""); setSizeSqftTouched(false);
    setBudgetMin(""); setBudgetMax(""); setExtra({ ...emptyExtra }); setFollowUpDate("");
    setStatus("NEW"); setError(""); setDupMatches(null);
  }

  function close() {
    onClose();
    reset();
  }

  async function save(force = false) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/clients/requirements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          altPhone,
          categoryId: category?.id,
          summary,
          description,
          societyId,
          phaseId,
          blockId,
          locationText,
          sizeMarla: sizeMarla || null,
          sizeSqft: effectiveSqft || null,
          budgetMin: budgetMin || null,
          budgetMax: budgetMax || null,
          details: categorySlug ? buildDetails(categorySlug, extra) : {},
          status,
          dueAt: followUpDate || null,
          force,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        matches?: { id: string; code: string; name: string; phoneDisplay: string; requirements: number }[];
        client?: { id: string };
      };
      if (res.status === 409 && data.matches) {
        setDupMatches(data.matches);
        setBusy(false);
        return;
      }
      if (!res.ok) {
        setError(data.error || "Could not save");
        setBusy(false);
        return;
      }
      close();
      onSaved?.(data.client?.id || "");
      router.refresh();
    } catch {
      setError("Network error — please try again");
      setBusy(false);
    }
  }

  const marlaHint = society ? `1 Marla = ${society.marlaSqft} sqft in ${society.name}` : "Select a society to auto-convert sqft";

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => (!v ? close() : undefined)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add New Client</DialogTitle>
            <DialogDescription>
              Required: client name, contact number, category and requirement summary. Date &amp; time are
              recorded automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            {/* client identity */}
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ac-name">Client name *</Label>
                <Input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Muhammad Ali" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-phone">Contact number *</Label>
                <Input id="ac-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03XX XXXXXXX or +92…" />
                {phone ? (
                  <p className="text-[11px] text-muted-foreground">Saved as normalized digits for search; shown readable.</p>
                ) : null}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ac-alt">Alternate number (optional)</Label>
                <Input id="ac-alt" type="tel" value={altPhone} onChange={(e) => setAltPhone(e.target.value)} placeholder="optional" />
              </div>
            </section>

            {/* requirement */}
            <section className="space-y-3 rounded-lg border border-border p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Requirement category *</Label>
                  <Select value={categorySlug} onValueChange={(v) => { setCategorySlug(v); }}>
                    <SelectTrigger aria-label="Category"><SelectValue placeholder="Select category" /></SelectTrigger>
                    <SelectContent>
                      {lookups.categories.filter((c) => c.active).map((c) => (
                        <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as ReqStatus)}>
                    <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NEW">New</SelectItem>
                      <SelectItem value="CONTACTED">Contacted</SelectItem>
                      <SelectItem value="INTERESTED">Interested</SelectItem>
                      <SelectItem value="FOLLOW_UP">Follow-up</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ac-summary">Requirement summary *</Label>
                <Input id="ac-summary" value={summary} onChange={(e) => setSummary(e.target.value)}
                  placeholder="e.g. 5 Marla residential plot, D Block, budget 170 Lakh" />
              </div>

              {/* location */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Society / area</Label>
                  <Select value={societyId || undefined} onValueChange={(v) => { setSocietyId(v); setPhaseId(""); setBlockId(""); }}>
                    <SelectTrigger aria-label="Society"><SelectValue placeholder="Select or leave empty" /></SelectTrigger>
                    <SelectContent>
                      {lookups.societies.filter((s) => s.active).map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Phase</Label>
                  <Select value={phaseId || undefined} onValueChange={(v) => { setPhaseId(v); setBlockId(""); }} disabled={!societyId}>
                    <SelectTrigger aria-label="Phase"><SelectValue placeholder={societyId ? "Select phase" : "—"} /></SelectTrigger>
                    <SelectContent>
                      {phases.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Block</Label>
                  <Select value={blockId || undefined} onValueChange={setBlockId} disabled={!phaseId || blocks.length === 0}>
                    <SelectTrigger aria-label="Block"><SelectValue placeholder={phaseId && blocks.length ? "Select block" : "—"} /></SelectTrigger>
                    <SelectContent>
                      {blocks.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="ac-loctext">Other location (if not listed above)</Label>
                  <Input id="ac-loctext" value={locationText} onChange={(e) => setLocationText(e.target.value)}
                    placeholder="e.g. Excise and Taxation Housing Society" disabled={Boolean(societyId)} />
                </div>
              </div>

              {/* size / budget */}
              {fields ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {fields.sizeMarla ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="ac-marla">Size (Marla)</Label>
                      <Input id="ac-marla" type="number" min="0" step="0.5" value={sizeMarla} onChange={(e) => setSizeMarla(e.target.value)} placeholder="e.g. 5" />
                      <p className="text-[11px] text-muted-foreground">{marlaHint}</p>
                    </div>
                  ) : null}
                  {fields.sizeSqft ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="ac-sqft">Size (sq ft){fields.sizeMarla ? " — auto, editable" : ""}</Label>
                      <Input id="ac-sqft" type="number" min="0" value={effectiveSqft}
                        onChange={(e) => { setSizeSqft(e.target.value); setSizeSqftTouched(true); }} />
                    </div>
                  ) : null}
                  {fields.rent ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="ac-bmax">Monthly budget (PKR)</Label>
                      <Input id="ac-bmax" type="number" min="0" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} placeholder="e.g. 65000" />
                      {budgetMax ? <p className="text-[11px] text-muted-foreground">{formatPKR(Number(budgetMax), true)}</p> : null}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="ac-bmin">Budget from (PKR, optional)</Label>
                        <Input id="ac-bmin" type="number" min="0" value={budgetMin} onChange={(e) => setBudgetMin(e.target.value)} />
                        {budgetMin ? <p className="text-[11px] text-muted-foreground">{formatPKR(Number(budgetMin))}</p> : null}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="ac-bmax">Budget to (PKR)</Label>
                        <Input id="ac-bmax" type="number" min="0" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)} placeholder="e.g. 17000000" />
                        {budgetMax ? <p className="text-[11px] text-muted-foreground">{formatPKR(Number(budgetMax))}</p> : null}
                      </div>
                    </>
                  )}
                </div>
              ) : null}

              {/* category-specific extras */}
              {fields ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {fields.bedrooms ? (
                    <div className="space-y-1.5">
                      <Label>Bedrooms</Label>
                      <Input type="number" min="0" value={extra.bedrooms} onChange={(e) => setExtra({ ...extra, bedrooms: e.target.value })} />
                    </div>
                  ) : null}
                  {fields.bathrooms ? (
                    <div className="space-y-1.5">
                      <Label>Bathrooms</Label>
                      <Input type="number" min="0" value={extra.bathrooms} onChange={(e) => setExtra({ ...extra, bathrooms: e.target.value })} />
                    </div>
                  ) : null}
                  {fields.corner ? (
                    <label className="flex items-center gap-2 pt-5 text-sm text-foreground">
                      <Checkbox checked={extra.corner} onCheckedChange={(v) => setExtra({ ...extra, corner: v === true })} />
                      Corner preference
                    </label>
                  ) : null}
                  {fields.possession ? (
                    <div className="space-y-1.5">
                      <Label>Possession</Label>
                      <Select value={extra.possession || undefined} onValueChange={(v) => setExtra({ ...extra, possession: v })}>
                        <SelectTrigger aria-label="Possession"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>{POSSESSION_OPTIONS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {fields.roadWidth ? (
                    <div className="space-y-1.5">
                      <Label>Road width</Label>
                      <Input value={extra.roadWidth} onChange={(e) => setExtra({ ...extra, roadWidth: e.target.value })} placeholder={ROAD_WIDTHS_PLACEHOLDER} />
                    </div>
                  ) : null}
                  {fields.parking ? (
                    <div className="space-y-1.5">
                      <Label>Parking</Label>
                      <Select value={extra.parking || undefined} onValueChange={(v) => setExtra({ ...extra, parking: v })}>
                        <SelectTrigger aria-label="Parking"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Parking Required">Parking Required</SelectItem>
                          <SelectItem value="Street Parking">Street Parking</SelectItem>
                          <SelectItem value="Not Needed">Not Needed</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {fields.construction ? (
                    <div className="space-y-1.5">
                      <Label>Construction status</Label>
                      <Select value={extra.construction || undefined} onValueChange={(v) => setExtra({ ...extra, construction: v })}>
                        <SelectTrigger aria-label="Construction"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Brand New">Brand New</SelectItem>
                          <SelectItem value="Under Construction">Under Construction</SelectItem>
                          <SelectItem value="Resale">Resale</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {fields.floor ? (
                    <div className="space-y-1.5">
                      <Label>Floor</Label>
                      <Input value={extra.floor} onChange={(e) => setExtra({ ...extra, floor: e.target.value })} placeholder="e.g. 2nd floor" />
                    </div>
                  ) : null}
                  {fields.portion ? (
                    <div className="space-y-1.5">
                      <Label>Floor / portion</Label>
                      <Input value={extra.portion} onChange={(e) => setExtra({ ...extra, portion: e.target.value })} placeholder="e.g. Upper portion" />
                    </div>
                  ) : null}
                  {fields.furnishing ? (
                    <div className="space-y-1.5">
                      <Label>Furnishing</Label>
                      <Select value={extra.furnishing || undefined} onValueChange={(v) => setExtra({ ...extra, furnishing: v })}>
                        <SelectTrigger aria-label="Furnishing"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Unfurnished">Unfurnished</SelectItem>
                          <SelectItem value="Semi Furnished">Semi Furnished</SelectItem>
                          <SelectItem value="Furnished">Furnished</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {fields.intendedUse ? (
                    <div className="space-y-1.5">
                      <Label>Intended use</Label>
                      <Input value={extra.intendedUse} onChange={(e) => setExtra({ ...extra, intendedUse: e.target.value })} placeholder="e.g. Office, call center" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="ac-desc">Description / other requirements</Label>
                <Textarea id="ac-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. client wants a corner plot with possession, near mosque" />
              </div>
            </section>

            {/* follow-up */}
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ac-fu">First follow-up date (optional)</Label>
                <Input id="ac-fu" type="datetime-local" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
              </div>
            </section>

            {error ? (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
            ) : null}
            {budgetMax && !fields?.rent ? (
              <p className="text-[11px] text-muted-foreground">Budget reads as: {pkrInWords(Number(budgetMax))}</p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
              <Button type="button" onClick={() => save(false)} disabled={busy || !name || !phone || !categorySlug || summary.trim().length < 3}>
                {busy ? "Saving…" : "Save client"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* duplicate phone warning (spec §5) */}
      <Dialog open={Boolean(dupMatches)} onOpenChange={(v) => (!v ? setDupMatches(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Matching phone number found</DialogTitle>
            <DialogDescription>
              A client with this phone number already exists in your permitted records. You can add this new
              requirement to the existing client instead of creating a duplicate.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {(dupMatches || []).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-foreground">{m.name} <span className="text-xs text-muted-foreground">({m.code})</span></p>
                  <p className="text-xs text-muted-foreground">{m.phoneDisplay} · {m.requirements} requirement(s)</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => { setDupMatches(null); close(); router.push(`/clients/clients/${m.id}`); }}>
                  Open client
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setDupMatches(null)}>Back to form</Button>
            <Button variant="destructive" onClick={() => { setDupMatches(null); save(true); }}>Create new client anyway</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
