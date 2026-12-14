"use client";

/**
 * B2B Finder tab (Phase 2) — find Lahore companies that could lease
 * commercial floors, keep the pipeline, and pitch them with AI-written
 * emails. Sending runs through the owner's own Gmail (Settings → Email
 * automation): one click per company, a batch button, or the daily 10AM
 * auto-send (opt-in switch). No draft leaves without a real send record.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertCircle,
  Briefcase,
  Building2,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  Inbox,
  Layers,
  Loader2,
  Mail,
  MapPin,
  NotebookPen,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { B2BProspect, B2BFindResult, B2BHarvestResult } from "@/lib/types";
import {
  AdminApi,
  AdminCard,
  BRAND_BTN,
  SCROLLBAR_CLS,
  Segmented,
  errorMessage,
  fadeUp,
  isAuthLoss,
  timeAgo,
} from "./admin-shared";

const PROSPECT_META: Record<string, { label: string; chip: string; dot: string }> = {
  NEW: {
    label: "New",
    chip: "bg-[#0F766E]/10 text-[#0F766E] dark:text-[#2DD4BF]",
    dot: "#0F766E",
  },
  EMAILED: {
    label: "Emailed",
    chip: "bg-[#C9A227]/15 text-[#8A7119] dark:text-[#E3C34A]",
    dot: "#C9A227",
  },
  REPLIED: {
    label: "Replied",
    chip: "bg-[#AF52DE]/10 text-[#8E44AD] dark:text-[#C77DEB]",
    dot: "#AF52DE",
  },
  INTERESTED: {
    label: "Interested",
    chip: "bg-[#30B0C7]/12 text-[#0E7490] dark:text-[#5BD1E0]",
    dot: "#30B0C7",
  },
  MEETING: {
    label: "Meeting",
    chip: "bg-[#FF9500]/12 text-[#B25000] dark:text-[#FFB25C]",
    dot: "#FF9500",
  },
  NOT_INTERESTED: {
    label: "Not interested",
    chip: "bg-[#E5484D]/10 text-[#D5303B] dark:text-[#F26B6F]",
    dot: "#E5484D",
  },
  CLOSED: {
    label: "Closed",
    chip: "bg-neutral-500/10 text-neutral-500 dark:text-neutral-400",
    dot: "#737373",
  },
};

const STATUS_ORDER = ["NEW", "EMAILED", "REPLIED", "INTERESTED", "MEETING", "NOT_INTERESTED", "CLOSED"] as const;

const TOPICS = [
  { value: "all", label: "All types" },
  { value: "retail", label: "Stores & brands" },
  { value: "banks", label: "Banks & finance" },
  { value: "b2c", label: "B2C & dealers" },
  { value: "it", label: "IT & software" },
  { value: "sales", label: "Sales & BPO" },
  { value: "food", label: "Restaurants" },
  { value: "health", label: "Clinics & hospitals" },
  { value: "education", label: "Schools & academies" },
  { value: "auto", label: "Showrooms & dealers" },
  { value: "industry", label: "Factories & exporters" },
  { value: "services", label: "Gyms & services" },
  { value: "office", label: "Office seekers" },
];

/** Build a mailto: link from the drafted pitch ("Subject: ...\n\n<body>"). */
function mailto(to: string, pitch: string): string {
  const m = pitch.match(/^Subject:\s*(.+)$/m);
  const subject = m?.[1]?.trim() ?? "Office space for your team — City Line Property";
  const body = pitch.replace(/^Subject:.*$/m, "").trim();
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function AdminB2B({ api }: { api: AdminApi }) {
  const [prospects, setProspects] = useState<B2BProspect[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [auto, setAuto] = useState<{ enabled: boolean; lastRun: { at?: string; sent?: number; failed?: number; found?: number; skippedReason?: string } | null } | null>(null);

  // finder
  const [topic, setTopic] = useState<string>("all");
  const [customQuery, setCustomQuery] = useState("");
  const [finding, setFinding] = useState(false);
  const [harvestBusy, setHarvestBusy] = useState(false);
  const [deepBusy, setDeepBusy] = useState(false);
  const [deepRounds, setDeepRounds] = useState("5");
  const [deepProgress, setDeepProgress] = useState<{ round: number; total: number; added: number; emails: number } | null>(null);
  const [lastFind, setLastFind] = useState<B2BFindResult | null>(null);

  // filters
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // per-card UI state
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pitchBusy, setPitchBusy] = useState<Record<string, boolean>>({});
  const [sendBusy, setSendBusy] = useState<Record<string, boolean>>({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [draftEdit, setDraftEdit] = useState<Record<string, string>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<B2BProspect | null>(null);

  const qd = useDebounced(q);

  useEffect(() => {
    let alive = true;
    api<{ smtp?: { configured?: boolean } }>("/api/admin/settings")
      .then((d) => {
        if (alive) setSmtpConfigured(Boolean(d.smtp?.configured));
      })
      .catch(() => {
        if (alive) setSmtpConfigured(false);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  useEffect(() => {
    let alive = true;
    const sp = new URLSearchParams();
    if (qd) sp.set("q", qd);
    if (statusFilter !== "ALL") sp.set("status", statusFilter);
    api<{ prospects: B2BProspect[]; auto?: { enabled: boolean; lastRun: { at?: string; sent?: number; failed?: number; found?: number; skippedReason?: string } | null } }>(
      `/api/admin/b2b/prospects?${sp.toString()}`
    )
      .then((d) => {
        if (alive) {
          setProspects(d.prospects);
          setAuto(d.auto ?? null);
          setFailed(null);
        }
      })
      .catch((err) => {
        if (!alive || isAuthLoss(err)) return;
        setFailed(errorMessage(err));
        setProspects([]);
      });
    return () => {
      alive = false;
    };
  }, [api, reload, qd, statusFilter]);

  const load = useCallback(() => setReload((r) => r + 1), []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of prospects ?? []) m.set(p.status, (m.get(p.status) ?? 0) + 1);
    return m;
  }, [prospects]);

  const runFind = async () => {
    setFinding(true);
    setLastFind(null);
    try {
      const result = await api<B2BFindResult>("/api/admin/b2b/find", {
        method: "POST",
        body: JSON.stringify({ topic, query: customQuery.trim() || undefined }),
      });
      setLastFind(result);
      if (result.added > 0) {
        toast.success(`${result.added} new companies added to the pipeline.`);
        load();
      } else if (result.found > 0) {
        toast.info(`Found ${result.found} companies — all were already in your list.`);
      } else {
        toast.info("No new companies found this round — try another topic or a custom search.");
      }
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setFinding(false);
    }
  };

  const runDeepFind = async (rounds: number) => {
    setDeepBusy(true);
    const acc = { added: 0, emails: 0 };
    setDeepProgress({ round: 0, total: rounds, added: 0, emails: 0 });
    try {
      for (let i = 1; i <= rounds; i++) {
        setDeepProgress({ round: i, total: rounds, added: acc.added, emails: acc.emails });
        const r = await api<B2BFindResult>("/api/admin/b2b/find", {
          method: "POST",
          body: JSON.stringify({ topic, query: customQuery.trim() || undefined }),
        });
        acc.added += r.added;
        acc.emails += r.emailsFound ?? 0;
        setLastFind(r);
        load();
      }
      toast.success(
        `Deep find done: ${acc.added} new companies, ${acc.emails} with email. Run it again tomorrow for more.`
      );
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setDeepBusy(false);
      setDeepProgress(null);
    }
  };

  const runHarvest = async () => {
    setHarvestBusy(true);
    try {
      const r = await api<B2BHarvestResult>("/api/admin/b2b/harvest-emails", {
        method: "POST",
      });
      if (r.filled > 0) {
        toast.success(
          `Found ${r.filled} new email${r.filled === 1 ? "" : "s"} on company websites.`
        );
        load();
      } else if (r.checked === 0) {
        toast.info("No company is missing an email right now.");
      } else {
        toast.info(
          `Checked ${r.checked} websites — no emails found there. Press Find companies for new leads.`
        );
      }
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setHarvestBusy(false);
    }
  };

  const patch = async (id: string, data: Record<string, unknown>) => {
    try {
      await api(`/api/admin/b2b/prospects/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      setProspects((list) =>
        list
          ? list.map((p) =>
              p.id === id
                ? { ...p, ...(data as Partial<B2BProspect>) }
                : p
            )
          : list
      );
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
      load();
    }
  };

  const writePitch = async (p: B2BProspect) => {
    setPitchBusy((s) => ({ ...s, [p.id]: true }));
    try {
      const draft = await api<{ email: string; subject: string; body: string }>(
        `/api/admin/b2b/prospects/${p.id}/pitch`,
        { method: "POST" }
      );
      setProspects((list) =>
        list ? list.map((x) => (x.id === p.id ? { ...x, pitchDraft: draft.email } : x)) : list
      );
      setDraftEdit((s) => ({ ...s, [p.id]: draft.email }));
      setExpanded((s) => ({ ...s, [p.id]: true }));
      toast.success("AI pitch email ready — review, then copy or open in email.");
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setPitchBusy((s) => ({ ...s, [p.id]: false }));
    }
  };

  const saveDraft = async (p: B2BProspect) => {
    const text = draftEdit[p.id];
    if (text === undefined) return;
    await patch(p.id, { pitchDraft: text });
    toast.success("Draft saved.");
  };

  const saveNotes = async (p: B2BProspect) => {
    const text = notesDraft[p.id];
    if (text === undefined || text === (p.notes ?? "")) return;
    await patch(p.id, { notes: text });
    toast.success("Notes saved.");
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/admin/b2b/prospects/${deleteTarget.id}`, { method: "DELETE" });
      setProspects((list) => (list ? list.filter((x) => x.id !== deleteTarget.id) : list));
      toast.success("Prospect removed.");
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setDeleteTarget(null);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to clipboard.");
    } catch {
      toast.error("Copy failed — select the text manually.");
    }
  };

  const send = async (ids: string[], limit?: number) => {
    if (smtpConfigured === false) {
      toast.info("First connect your Gmail — Settings → Email automation (App Password).", { duration: 6000 });
      return;
    }
    const batch = ids.length > 1;
    if (batch) setBatchBusy(true);
    else setSendBusy((s) => ({ ...s, [ids[0]]: true }));
    try {
      const d = await api<{
        sent: number;
        failed: number;
        skipped: number;
        capRemaining: number;
        note?: string;
        results: Array<{ companyName: string; ok: boolean; error?: string }>;
      }>("/api/admin/b2b/send", {
        method: "POST",
        body: JSON.stringify(ids.length > 1 ? { limit } : { ids }),
      });
      if (d.note) {
        toast.info(d.note, { duration: 6000 });
      } else if (d.sent > 0 && d.failed === 0) {
        toast.success(
          d.sent === 1
            ? `Email sent to ${d.results[0]?.companyName ?? "company"}.`
            : `${d.sent} pitch emails sent (${d.capRemaining} left today).`
        );
      } else if (d.sent === 0 && d.failed === 0) {
        toast.info("Nothing to send — no NEW companies with an email address.");
      } else {
        const bad = d.results.find((r) => !r.ok);
        toast.error(
          `${d.sent} sent, ${d.failed} failed${d.failed ? ` — ${bad?.error ?? "SMTP error"}` : ""}`,
          { duration: 7000 }
        );
      }
      load();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setBatchBusy(false);
      setSendBusy({});
    }
  };

  const loading = prospects === null;

  return (
    <div className="space-y-5">
      {failed && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5484D]/25 bg-[#E5484D]/[0.06] px-4 py-3 text-[13px] text-[#D5303B]">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" /> {failed}
          </span>
          <button onClick={load} className="font-semibold underline underline-offset-2">
            Retry
          </button>
        </div>
      )}

      {/* Finder header */}
      <motion.section {...fadeUp}>
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <h2 className="flex items-center gap-2 text-[15.5px] font-semibold text-neutral-900 dark:text-neutral-100">
                <Briefcase className="h-4.5 w-4.5 text-primary" />
                B2B Finder — all kinds of businesses
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                The AI searches the web for every kind of Lahore business — stores, brands,
                banks, B2C dealers & agents, clinics, schools, restaurants, showrooms, IT firms
                and more — and even opens their websites to pull real email addresses. Use
                <b className="font-semibold"> Deep find</b> for a big batch (runs the finder
                several times in a row), press it again other days, and the daily 10:00 AM run
                also finds new companies automatically — that is how the list grows to thousands.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => void runHarvest()}
                disabled={harvestBusy || finding || deepBusy}
                variant="outline"
                className="h-10 rounded-full border-border bg-card px-5 text-[13px] font-semibold"
              >
                {harvestBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Opening websites…
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4" /> Fill missing emails
                  </>
                )}
              </Button>
              <Button
                onClick={() => void send([], 5)}
                disabled={batchBusy || smtpConfigured === false}
                variant="outline"
                className="h-10 rounded-full border-border bg-card px-5 text-[13px] font-semibold"
              >
                {batchBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" /> Send next batch
                  </>
                )}
              </Button>
              <Select value={deepRounds} onValueChange={setDeepRounds}>
                <SelectTrigger
                  className="h-10 w-[70px] rounded-full border-border bg-card text-[13px]"
                  aria-label="Deep find rounds"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">×3</SelectItem>
                  <SelectItem value="5">×5</SelectItem>
                  <SelectItem value="10">×10</SelectItem>
                </SelectContent>
              </Select>
              <Button
                onClick={() => void runDeepFind(Number(deepRounds))}
                disabled={deepBusy || finding || harvestBusy}
                variant="outline"
                className="h-10 rounded-full border-border bg-card px-5 text-[13px] font-semibold"
              >
                {deepBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Round {deepProgress?.round ?? 0}/{deepProgress?.total ?? 0} —{" "}
                    {deepProgress?.added ?? 0} added, {deepProgress?.emails ?? 0} email
                  </>
                ) : (
                  <>
                    <Layers className="h-4 w-4" /> Deep find ×{deepRounds}
                  </>
                )}
              </Button>
              <Button
                onClick={() => void runFind()}
                disabled={finding || deepBusy}
                className={cn("h-10 rounded-full px-5 text-[13px] font-semibold", BRAND_BTN)}
              >
                {finding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Searching the web…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Find companies
                  </>
                )}
              </Button>
            </div>
          </div>

          {auto && (
            <p
              className={`mt-3 rounded-xl px-3.5 py-2 text-[12px] font-medium ${
                auto.enabled
                  ? "bg-[#34C759]/10 text-[#1E8E3E] dark:text-[#4ADE80]"
                  : "bg-muted text-neutral-500 dark:text-neutral-400"
              }`}
            >
              {auto.enabled
                ? "Auto-send is ON — every day 10:00 AM Pakistan time."
                : "Auto-send is OFF — turn it on in Settings → Email automation."}
              {auto.lastRun?.at && (
                <>
                  {" "}
                  Last run {timeAgo(auto.lastRun.at)}
                  {typeof auto.lastRun.sent === "number"
                    ? ` — sent ${auto.lastRun.sent}${auto.lastRun.failed ? `, failed ${auto.lastRun.failed}` : ""}${
                        typeof auto.lastRun.found === "number" && auto.lastRun.found > 0
                          ? `, found ${auto.lastRun.found} new companies`
                          : ""
                      }.`
                    : auto.lastRun.skippedReason
                      ? ` — ${auto.lastRun.skippedReason}.`
                      : "."}
                </>
              )}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Segmented
              layoutId="b2b-topic"
              options={TOPICS}
              value={topic}
              onChange={(v) => setTopic(v)}
            />
            <Input
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              placeholder="Or type your own search, e.g. 'software houses near DHA Lahore'"
              className="h-9 max-w-md flex-1 rounded-full border-border bg-neutral-50/70 text-[12.5px] dark:bg-muted/60"
              aria-label="Custom search query"
            />
          </div>

          {lastFind && (
            <p className="mt-3 rounded-xl bg-accent px-3.5 py-2 text-[12px] font-medium text-accent-foreground">
              Last run: {lastFind.found} companies found · {lastFind.added} added
              {typeof lastFind.emailsFound === "number"
                ? ` · ${lastFind.emailsFound} with email`
                : ""}
              {typeof lastFind.harvestFilled === "number" && lastFind.harvestFilled > 0
                ? ` (+${lastFind.harvestFilled} pulled from their websites)`
                : ""}
              {" "}· {lastFind.duplicates} already in your list.
            </p>
          )}
        </AdminCard>
      </motion.section>

      {/* Filters */}
      <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.04 }}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search companies, industry, email…"
              className="h-10 rounded-full border-border bg-card pl-10 text-[13px]"
              aria-label="Search prospects"
            />
          </div>
          <Segmented
            layoutId="b2b-status"
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            options={[
              { value: "ALL", label: "All" },
              ...STATUS_ORDER.map((s) => ({
                value: s,
                label: PROSPECT_META[s].label,
                badge: counts.get(s) ?? 0,
                dot: PROSPECT_META[s].dot,
              })),
            ]}
            className="max-w-full overflow-x-auto"
          />
          <Button
            variant="outline"
            onClick={load}
            className="h-10 shrink-0 rounded-full border-border bg-card px-3.5 text-[12.5px]"
            aria-label="Refresh prospects"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
        </div>
      </motion.section>

      {/* Prospect list */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-3xl" />
          ))}
        </div>
      ) : prospects.length === 0 ? (
        <AdminCard>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
              <Inbox className="h-7 w-7 text-accent-foreground" />
            </div>
            <p className="max-w-md text-[13px] text-neutral-500 dark:text-neutral-400">
              No companies in the pipeline yet. Pick a topic above and press{" "}
              <b className="font-semibold text-neutral-700 dark:text-neutral-300">Find companies</b> —
              new prospects land here automatically.
            </p>
          </div>
        </AdminCard>
      ) : (
        <div className={`max-h-[72rem] space-y-3 overflow-y-auto pr-1 ${SCROLLBAR_CLS}`}>
          {smtpConfigured === false && (
            <p className="rounded-2xl border border-[#C9A227]/30 bg-[#C9A227]/10 px-4 py-3 text-[12.5px] font-medium text-[#8A7119] dark:text-[#E3C34A]">
              Email sending is not connected yet — add your Gmail App Password in{" "}
              <b>Settings → Email automation</b> to enable one-click and daily auto-send.
            </p>
          )}
          {prospects.map((p, i) => (
            <motion.article
              key={p.id}
              {...fadeUp}
              transition={{ ...fadeUp.transition, delay: Math.min(0.03 * i, 0.3) }}
            >
              <AdminCard className="p-4 sm:p-5">
                {/* Head row */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-[14.5px] font-semibold text-neutral-900 dark:text-neutral-100">
                        {p.companyName}
                      </h3>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10.5px] font-bold",
                          PROSPECT_META[p.status]?.chip ?? PROSPECT_META.NEW.chip
                        )}
                      >
                        {PROSPECT_META[p.status]?.label ?? p.status}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-500 dark:text-neutral-400">
                      {p.industry && (
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3 w-3" /> {p.industry}
                        </span>
                      )}
                      {p.size && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" /> {p.size}
                        </span>
                      )}
                      {p.address && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {p.address}
                        </span>
                      )}
                      <span className="text-neutral-400 dark:text-neutral-500">
                        found {timeAgo(p.createdAt)}
                      </span>
                      {p.lastEmailedAt && (
                        <span className="flex items-center gap-1 font-medium text-[#8A7119] dark:text-[#E3C34A]">
                          <Mail className="h-3 w-3" /> sent {timeAgo(p.lastEmailedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      value={p.status}
                      onValueChange={(v) => void patch(p.id, { status: v })}
                    >
                      <SelectTrigger
                        className="h-8 w-[140px] rounded-full border-border bg-card text-[12px]"
                        aria-label={`Status for ${p.companyName}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_ORDER.map((s) => (
                          <SelectItem key={s} value={s} className="text-[12.5px]">
                            {PROSPECT_META[s].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget(p)}
                      className="h-8 shrink-0 rounded-full border-border px-2.5 text-[#D5303B] hover:bg-[#E5484D]/10"
                      aria-label={`Delete ${p.companyName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Contact row */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
                  {p.website && (
                    <a
                      href={p.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 rounded-full bg-neutral-50 px-3 py-1.5 font-medium text-neutral-600 transition-colors hover:bg-accent hover:text-accent-foreground dark:bg-muted/70 dark:text-neutral-300"
                    >
                      <Globe className="h-3.5 w-3.5" /> {hostOf(p.website) || p.website}
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </a>
                  )}
                  {p.email && (
                    <a
                      href={`mailto:${p.email}`}
                      className="flex items-center gap-1.5 rounded-full bg-neutral-50 px-3 py-1.5 font-medium text-neutral-600 transition-colors hover:bg-accent hover:text-accent-foreground dark:bg-muted/70 dark:text-neutral-300"
                    >
                      <Mail className="h-3.5 w-3.5" /> {p.email}
                    </a>
                  )}
                  {p.phone && (
                    <a
                      href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}
                      className="flex items-center gap-1.5 rounded-full bg-neutral-50 px-3 py-1.5 font-medium text-neutral-600 transition-colors hover:bg-accent hover:text-accent-foreground dark:bg-muted/70 dark:text-neutral-300"
                    >
                      <Phone className="h-3.5 w-3.5" /> {p.phone}
                    </a>
                  )}
                  {p.sourceUrl && (
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto text-[11px] text-neutral-400 underline underline-offset-2 hover:text-neutral-600 dark:hover:text-neutral-300"
                    >
                      source
                    </a>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => void writePitch(p)}
                    disabled={pitchBusy[p.id]}
                    className={cn("h-8 rounded-full px-3.5 text-[12px] font-semibold", BRAND_BTN)}
                  >
                    {pitchBusy[p.id] ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        {p.pitchDraft ? "Rewrite pitch" : "Write pitch (AI)"}
                      </>
                    )}
                  </Button>
                  {p.email && (
                    <Button
                      size="sm"
                      onClick={() => void send([p.id])}
                      disabled={sendBusy[p.id] || smtpConfigured === false}
                      className={cn("h-8 rounded-full px-3.5 text-[12px] font-semibold", BRAND_BTN)}
                    >
                      {sendBusy[p.id] ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Sending…
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          {p.pitchDraft ? "Send email" : "Write + send"}
                        </>
                      )}
                    </Button>
                  )}
                  {p.pitchDraft && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setExpanded((s) => ({ ...s, [p.id]: !s[p.id] }))}
                        className="h-8 rounded-full border-border bg-card px-3 text-[12px]"
                        aria-expanded={expanded[p.id]}
                      >
                        <ChevronDown
                          className={cn("h-3.5 w-3.5 transition-transform", expanded[p.id] && "rotate-180")}
                        />
                        {expanded[p.id] ? "Hide draft" : "View draft"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void copyText(p.pitchDraft ?? "")}
                        className="h-8 rounded-full border-border bg-card px-3 text-[12px]"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </Button>
                      {p.email && (
                        <a
                          href={mailto(p.email, p.pitchDraft)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/35 bg-card px-3 text-[12px] font-semibold text-accent-foreground transition-colors hover:bg-accent"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open in email
                        </a>
                      )}
                    </>
                  )}
                </div>

                {/* Pitch draft */}
                {p.pitchDraft && expanded[p.id] && (
                  <div className="mt-3 rounded-2xl border border-border bg-neutral-50/70 p-3.5 dark:bg-muted/60">
                    <Textarea
                      value={draftEdit[p.id] ?? p.pitchDraft}
                      onChange={(e) => setDraftEdit((s) => ({ ...s, [p.id]: e.target.value }))}
                      rows={9}
                      className="resize-y border-0 bg-transparent font-mono text-[12px] leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
                      aria-label={`Pitch draft for ${p.companyName}`}
                    />
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void saveDraft(p)}
                        className="h-8 rounded-full border-border bg-card px-3 text-[12px]"
                      >
                        Save draft
                      </Button>
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div className="mt-3 flex items-center gap-2">
                  <NotebookPen className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                  <Input
                    value={notesDraft[p.id] ?? p.notes ?? ""}
                    onChange={(e) => setNotesDraft((s) => ({ ...s, [p.id]: e.target.value }))}
                    placeholder="Private notes — who you talked to, what they said…"
                    className="h-8 rounded-full border-border bg-neutral-50/70 text-[12px] dark:bg-muted/60"
                    aria-label={`Notes for ${p.companyName}`}
                  />
                  {(notesDraft[p.id] ?? p.notes ?? "") !== (p.notes ?? "") && (
                    <Button
                      size="sm"
                      onClick={() => void saveNotes(p)}
                      className="h-8 shrink-0 rounded-full px-3 text-[12px]"
                    >
                      Save
                    </Button>
                  )}
                </div>
              </AdminCard>
            </motion.article>
          ))}
        </div>
      )}

      {/* Delete confirm */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleteTarget?.companyName}?</AlertDialogTitle>
            <AlertDialogDescription>
              The company card and its pitch draft will be deleted from your pipeline. This cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void remove()}
              className="bg-[#E5484D] text-white hover:bg-[#D5303B]"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function hostOf(website: string): string {
  try {
    return new URL(website).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
