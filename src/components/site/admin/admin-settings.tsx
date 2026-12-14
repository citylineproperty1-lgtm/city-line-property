"use client";

/**
 * Settings tab — WhatsApp webhook (auto-push leads), email automation (B2B
 * SMTP sender), contact info, change password. Data: GET/PUT
 * /api/admin/settings, POST /api/admin/settings/webhook-test, POST
 * /api/admin/settings/email-test, POST /api/admin/password.
 */

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import Image from "next/image";
import {
  BadgeCheck,
  BellRing,
  CircleSlash,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Info,
  KeyRound,
  Loader2,
  MailPlus,
  Map,
  Save,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { AREA_GUIDES } from "@/lib/areas";
import {
  AdminApi,
  AdminCard,
  BRAND_BTN,
  BRAND_OUTLINE,
  errorMessage,
  fadeUp,
  isAuthLoss,
  timeAgo,
} from "./admin-shared";

interface Settings {
  webhook_url: string;
  whatsapp_number: string;
  whatsapp_number_2: string;
  office_address: string;
  business_email: string;
  office_hours: string;
  smtp_host: string;
  smtp_port: string;
  smtp_user: string;
  smtp_from_name: string;
  b2b_daily_cap: string;
  b2b_auto_enabled: string;
  last_b2b_auto_run: string;
  wa_phone_number_id: string;
  wa_alerts_to: string;
  wa_template_name: string;
}

const EMPTY_SETTINGS: Settings = {
  webhook_url: "",
  whatsapp_number: "",
  whatsapp_number_2: "",
  office_address: "",
  business_email: "",
  office_hours: "",
  smtp_host: "",
  smtp_port: "",
  smtp_user: "",
  smtp_from_name: "",
  b2b_daily_cap: "",
  b2b_auto_enabled: "",
  last_b2b_auto_run: "",
  wa_phone_number_id: "",
  wa_alerts_to: "",
  wa_template_name: "",
};

export function AdminSettings({ api }: { api: AdminApi }) {
  const [state, setState] = useState<{
    key: string;
    settings: Settings;
    smtpConfigured: boolean;
    telegram: { configured: boolean; chatFound: boolean; chatId: string };
    waCloud: { configured: boolean; phoneNumberId: string; alertsTo: string; templateName: string };
  } | null>(null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const key = `settings-${reload}`;

  useEffect(() => {
    let alive = true;
    api<{
      settings: Partial<Settings>;
      smtp?: { configured?: boolean };
      telegram?: { configured?: boolean; chatFound?: boolean; chatId?: string };
      waCloud?: { configured?: boolean; phoneNumberId?: string; alertsTo?: string; templateName?: string };
    }>("/api/admin/settings")
      .then((d) => {
        if (alive)
          setState({
            key,
            settings: { ...EMPTY_SETTINGS, ...d.settings },
            smtpConfigured: Boolean(d.smtp?.configured),
            telegram: {
              configured: Boolean(d.telegram?.configured),
              chatFound: Boolean(d.telegram?.chatFound),
              chatId: d.telegram?.chatId ?? "",
            },
            waCloud: {
              configured: Boolean(d.waCloud?.configured),
              phoneNumberId: d.waCloud?.phoneNumberId ?? "",
              alertsTo: d.waCloud?.alertsTo ?? "",
              templateName: d.waCloud?.templateName ?? "",
            },
          });
      })
      .catch((err) => {
        if (!alive || isAuthLoss(err)) return;
        setLoadError(errorMessage(err));
        setState({
          key,
          settings: { ...EMPTY_SETTINGS },
          smtpConfigured: false,
          telegram: { configured: false, chatFound: false, chatId: "" },
          waCloud: { configured: false, phoneNumberId: "", alertsTo: "", templateName: "" },
        });
      });
    return () => {
      alive = false;
    };
  }, [key, api]);

  const loading = !state || state.key !== key;
  const settings = state?.key === key ? state.settings : null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-5">
      {loadError && (
        <p className="rounded-2xl border border-[#E5484D]/25 bg-[#E5484D]/[0.06] px-4 py-3 text-[13px] text-[#D5303B]">
          {loadError}
        </p>
      )}
      <WebhookCard api={api} settings={settings} onSaved={() => setReload((r) => r + 1)} />
      <WaCloudCard
        api={api}
        settings={settings}
        waCloud={state.waCloud}
        onSaved={() => setReload((r) => r + 1)}
      />
      <EmailCard
        api={api}
        settings={settings}
        smtpConfigured={state.smtpConfigured}
        onSaved={() => setReload((r) => r + 1)}
      />
      <ContactCard api={api} settings={settings} onSaved={() => setReload((r) => r + 1)} />
      <AreaMapsCard api={api} />
      <PasswordCard api={api} />
      <TelegramCard
        api={api}
        telegram={state.telegram}
        onSaved={() => setReload((r) => r + 1)}
      />
    </div>
  );
}

/* ------------------------------ Webhook card ------------------------------ */

function WebhookCard({
  api,
  settings,
  onSaved,
}: {
  api: AdminApi;
  settings: Settings;
  onSaved: () => void;
}) {
  const [url, setUrl] = useState(settings.webhook_url);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const configured = Boolean(settings.webhook_url);

  const save = async () => {
    setSaving(true);
    try {
      const d = await api<{ ok: boolean; webhookConfigured: boolean }>("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ webhook_url: url.trim() }),
      });
      toast.success(
        d.webhookConfigured ? "Webhook URL saved" : "Webhook URL cleared"
      );
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const d = await api<{ ok: boolean; status: string }>("/api/admin/settings/webhook-test", {
        method: "POST",
        body: JSON.stringify(url.trim() ? { url: url.trim() } : {}),
      });
      toast.success(`Test message delivered — ${d.status}`);
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <motion.section {...fadeUp}>
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <BellRing className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
                WhatsApp webhook — auto alerts (leads + daily report)
              </h3>
              <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
                Free bridge (CallMeBot). No reply from them? Use the official{" "}
                <strong>WhatsApp Cloud API</strong> card below.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
              configured
                ? "border-[#34C759]/30 bg-[#34C759]/10 text-[#1E8E3E] dark:text-[#4ADE80]"
                : "border-border bg-muted text-neutral-500 dark:text-neutral-400"
            }`}
          >
            {configured ? (
              <>
                <BadgeCheck className="h-3.5 w-3.5" /> Configured
              </>
            ) : (
              <>
                <CircleSlash className="h-3.5 w-3.5" /> Not configured
              </>
            )}
          </span>
        </div>

        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="webhook-url" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              Webhook URL
            </Label>
            <Input
              id="webhook-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.callmebot.com/whatsapp.php?phone=923…&text={MESSAGE}&apikey=…"
              className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void save()}
              disabled={saving}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save URL
            </Button>
            <Button
              onClick={() => void test()}
              disabled={testing || (!configured && !url.trim())}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_OUTLINE}`}
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send test message
            </Button>
          </div>

          <div className="rounded-2xl border border-primary/20 bg-accent/60 p-4">
            <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-accent-foreground">
              <Info className="h-3.5 w-3.5" /> How it works
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
              <li>
                Save this number in your phone contacts (name it &ldquo;CallMeBot&rdquo;):{" "}
                <strong className="text-neutral-800 dark:text-neutral-100">+34 644 51 95 23</strong>{" "}
                (Spanish number — the +34 is required).
              </li>
              <li>
                Open WhatsApp and send this exact one-line message (English) to that contact:{" "}
                <code className="rounded bg-card/70 px-1 py-px text-[11px]">
                  I allow callmebot to send me messages
                </code>
                . Wait 1–5 minutes for their reply.
              </li>
              <li>
                The reply contains your personal link with{" "}
                <code className="rounded bg-card/70 px-1 py-px text-[11px]">apikey=…</code>. Paste the
                whole link in the Webhook URL field above and press <strong>Save</strong> — the{" "}
                <code className="text-[11px]">text=</code> part is fixed automatically, no editing
                needed.
              </li>
              <li>
                Press <strong>Send test message</strong>. If the test WhatsApp arrives on your phone,
                everything is live: new leads, the daily 7AM report and B2B summaries all arrive
                automatically.
              </li>
            </ol>
            <p className="mt-2 text-[11.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              No reply from CallMeBot? Check: contact saved with +34, message text exactly as above,
              sent from your normal WhatsApp app. Still nothing after 10 minutes — send the message
              again. (Make.com / n8n / Zapier URLs also work — they receive a JSON POST.)
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              No reply from CallMeBot at all? Use the <strong>Telegram</strong> card below — official
              free API, same alerts, no third-party bridge.
            </p>
          </div>
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* --------------------------- WhatsApp Cloud card -------------------------- */

function WaCloudCard({
  api,
  settings,
  waCloud,
  onSaved,
}: {
  api: AdminApi;
  settings: Settings;
  waCloud: { configured: boolean; phoneNumberId: string; alertsTo: string; templateName: string };
  onSaved: () => void;
}) {
  const [token, setToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState(settings.wa_phone_number_id);
  const [alertsTo, setAlertsTo] = useState(settings.wa_alerts_to);
  const [templateName, setTemplateName] = useState(settings.wa_template_name);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const body: Record<string, string> = {
        wa_phone_number_id: phoneNumberId.trim(),
        wa_alerts_to: alertsTo.trim(),
        wa_template_name: templateName.trim(),
      };
      if (token.trim()) body.wa_cloud_token = token.trim();
      await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(body) });
      toast.success("WhatsApp Cloud API settings saved");
      setToken("");
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      await api("/api/admin/settings/wa-cloud-test", { method: "POST", body: JSON.stringify({}) });
      toast.success("Test message sent — check your WhatsApp");
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <motion.section {...fadeUp}>
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <BadgeCheck className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
                WhatsApp Cloud API — official (recommended)
              </h3>
              <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
                Meta&apos;s own API. Free, safe for your number, always works. Leads + daily 7AM
                report + B2B summaries arrive on your WhatsApp.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
              waCloud.configured
                ? "border-[#34C759]/30 bg-[#34C759]/10 text-[#1E8E3E] dark:text-[#4ADE80]"
                : "border-border bg-muted text-neutral-500 dark:text-neutral-400"
            }`}
          >
            {waCloud.configured ? (
              <>
                <BadgeCheck className="h-3.5 w-3.5" /> Connected
              </>
            ) : (
              <>
                <CircleSlash className="h-3.5 w-3.5" /> Not connected
              </>
            )}
          </span>
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="wa-pid" className="text-[12px] text-neutral-500 dark:text-neutral-400">
                Phone number ID (Meta dashboard)
              </Label>
              <Input
                id="wa-pid"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="123456789012345"
                className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-to" className="text-[12px] text-neutral-500 dark:text-neutral-400">
                Your WhatsApp number that receives alerts
              </Label>
              <Input
                id="wa-to"
                value={alertsTo}
                onChange={(e) => setAlertsTo(e.target.value)}
                placeholder="923094499940"
                className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-token" className="text-[12px] text-neutral-500 dark:text-neutral-400">
                Access token — write-only, stays on the server
              </Label>
              <Input
                id="wa-token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="EAAG… (paste new token to replace)"
                className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
                autoComplete="off"
                spellCheck={false}
                type="password"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-tpl" className="text-[12px] text-neutral-500 dark:text-neutral-400">
                Template name (optional — for the 7AM report)
              </Label>
              <Input
                id="wa-tpl"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="clp_alert (utility, body = {{1}})"
                className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void save()}
              disabled={saving || !phoneNumberId.trim() || !alertsTo.trim()}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save
            </Button>
            <Button
              onClick={() => void test()}
              disabled={testing || !waCloud.configured}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_OUTLINE}`}
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send test message
            </Button>
          </div>

          <div className="rounded-2xl border border-primary/20 bg-accent/60 p-4">
            <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-accent-foreground">
              <Info className="h-3.5 w-3.5" /> Setup — about 15 minutes, one time
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
              <li>
                Open <strong>developers.facebook.com</strong> → log in with your Facebook account →
                <strong> My Apps</strong> → <strong>Create App</strong> → pick{" "}
                <strong>Business</strong> → Create.
              </li>
              <li>
                In the app, find <strong>WhatsApp</strong> → <strong>API Setup</strong>. It shows a
                TEST number and a <strong>Phone number ID</strong> — copy the ID here.
              </li>
              <li>
                Same page, under <strong>To</strong>: add YOUR WhatsApp number (with 92, no +) and
                verify it with the code WhatsApp sends you.
              </li>
              <li>
                Copy the <strong>Access token</strong> shown on the same page → paste it above.
              </li>
              <li>
                Press <strong>Save</strong>. In your WhatsApp, send <code className="text-[11px]">hi</code>{" "}
                to the TEST number once → then press <strong>Send test message</strong>.
              </li>
              <li>
                Later, make the token permanent: business.facebook.com → Business Settings →{" "}
                <strong>System users</strong> → Add (Admin) → Generate token → tick{" "}
                <code className="text-[11px]">whatsapp_business_messaging</code> → paste the new
                token here again. The 24-hour test token expires — this one never does.
              </li>
            </ol>
            <p className="mt-2 text-[11.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              For the automatic 7AM report, create one template in the Meta dashboard (WhatsApp →
              Templates → Utility, name <code className="text-[11px]">clp_alert</code>, body{" "}
              <code className="text-[11px]">{"{{1}}"}</code>) and put the name in the Template field
              above. Until then the report button works whenever the 24-hour window is open (send{" "}
              <code className="text-[11px]">hi</code> to the test number to open it).
            </p>
          </div>
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* ------------------------------ Telegram card ----------------------------- */

function TelegramCard({
  api,
  telegram,
  onSaved,
}: {
  api: AdminApi;
  telegram: { configured: boolean; chatFound: boolean; chatId: string };
  onSaved: () => void;
}) {
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [testing, setTesting] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ telegram_bot_token: token.trim() }),
      });
      toast.success("Telegram bot token saved");
      setToken("");
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const findChat = async () => {
    setChecking(true);
    try {
      const d = await api<{ ok: boolean; chatId: string; name?: string; bot?: { username?: string } }>(
        "/api/admin/settings/telegram-check",
        { method: "POST", body: JSON.stringify(token.trim() ? { token: token.trim() } : {}) }
      );
      toast.success(
        `Chat linked: ${d.name ?? d.chatId}${d.bot?.username ? ` (bot @${d.bot.username})` : ""}`
      );
      setToken("");
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      await api("/api/admin/settings/telegram-test", { method: "POST", body: JSON.stringify({}) });
      toast.success("Test message sent — check your Telegram");
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  const active = telegram.configured && telegram.chatFound;

  return (
    <motion.section {...fadeUp}>
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <Send className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
                Telegram alerts — optional backup (only if you want it)
              </h3>
              <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
                Same alerts as WhatsApp — leads, daily 7AM report, B2B summaries. Official free API,
                no third-party bridge.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
              active
                ? "border-[#34C759]/30 bg-[#34C759]/10 text-[#1E8E3E] dark:text-[#4ADE80]"
                : telegram.configured
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-border bg-muted text-neutral-500 dark:text-neutral-400"
            }`}
          >
            {active ? (
              <>
                <BadgeCheck className="h-3.5 w-3.5" /> Active (chat {telegram.chatId})
              </>
            ) : telegram.configured ? (
              <>
                <CircleSlash className="h-3.5 w-3.5" /> Token saved — link your chat
              </>
            ) : (
              <>
                <CircleSlash className="h-3.5 w-3.5" /> Not set up
              </>
            )}
          </span>
        </div>

        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="tg-token" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              Bot token (from @BotFather) — write-only, stays on the server
            </Label>
            <Input
              id="tg-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
              className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
              autoComplete="off"
              spellCheck={false}
              type="password"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void save()}
              disabled={saving || !token.trim()}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save token
            </Button>
            <Button
              onClick={() => void findChat()}
              disabled={checking || (!telegram.configured && !token.trim())}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_OUTLINE}`}
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
              Find my chat
            </Button>
            <Button
              onClick={() => void test()}
              disabled={testing || !telegram.chatFound}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_OUTLINE}`}
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send test message
            </Button>
          </div>

          <div className="rounded-2xl border border-primary/20 bg-accent/60 p-4">
            <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-accent-foreground">
              <Info className="h-3.5 w-3.5" /> Setup — 5 steps, about 5 minutes
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
              <li>
                Install the <strong>Telegram</strong> app on your phone (free, Play Store / App
                Store) and sign up with your number.
              </li>
              <li>
                In Telegram, search <strong>@BotFather</strong> and send it:{" "}
                <code className="rounded bg-card/70 px-1 py-px text-[11px]">/newbot</code>
              </li>
              <li>
                It asks a name → type <code className="rounded bg-card/70 px-1 py-px text-[11px]">City Line Alerts</code>.
                Then a username → anything ending in <code className="rounded bg-card/70 px-1 py-px text-[11px]">_bot</code>{" "}
                (example: <code className="rounded bg-card/70 px-1 py-px text-[11px]">cityline_alerts_bot</code>).
              </li>
              <li>
                BotFather replies with a <strong>token</strong> (long text with a{" "}
                <code className="text-[11px]">:</code> in the middle). Copy it → paste above →{" "}
                <strong>Save token</strong>.
              </li>
              <li>
                Open your bot (the <code className="text-[11px]">t.me/…</code> link BotFather gives
                you) → press <strong>START</strong> → send <code className="text-[11px]">hi</code>.
                Then come back and press <strong>Find my chat</strong> →{" "}
                <strong>Send test message</strong>.
              </li>
            </ol>
            <p className="mt-2 text-[11.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              &ldquo;Find my chat&rdquo; reads your bot&apos;s inbox and links your chat
              automatically. Works side by side with the WhatsApp webhook — when both are set, the
              report arrives on both.
            </p>
          </div>
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* ------------------------------- Email card ------------------------------- */

function EmailCard({
  api,
  settings,
  smtpConfigured,
  onSaved,
}: {
  api: AdminApi;
  settings: Settings;
  smtpConfigured: boolean;
  onSaved: () => void;
}) {
  const [user, setUser] = useState(settings.smtp_user);
  const [pass, setPass] = useState("");
  const [host, setHost] = useState(settings.smtp_host);
  const [port, setPort] = useState(settings.smtp_port);
  const [fromName, setFromName] = useState(settings.smtp_from_name);
  const [cap, setCap] = useState(settings.b2b_daily_cap);
  const [auto, setAuto] = useState(settings.b2b_auto_enabled === "on");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        smtp_user: user.trim(),
        smtp_host: host.trim(),
        smtp_port: port.trim(),
        smtp_from_name: fromName.trim(),
        b2b_daily_cap: cap.trim() || "25",
        b2b_auto_enabled: auto ? "on" : "off",
      };
      if (pass.trim()) payload.smtp_pass = pass.trim();
      await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(payload) });
      toast.success(auto && !smtpConfigured ? "Saved — now press 'Send test email'" : "Email automation saved");
      setPass("");
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      await api("/api/admin/settings/email-test", {
        method: "POST",
        body: JSON.stringify(user.trim() ? { email: user.trim() } : {}),
      });
      toast.success("Test email sent — check the inbox (and spam folder).");
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  // The auto-send switch saves IMMEDIATELY on toggle (no Save press needed) —
  // the owner once toggled it and left, so the cron kept skipping silently.
  const toggleAuto = async (v: boolean) => {
    setAuto(v);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ b2b_auto_enabled: v ? "on" : "off" }),
      });
      toast.success(v ? "Auto-send is ON — next run 10:00 AM Pakistan time" : "Auto-send is OFF");
      onSaved();
    } catch (err) {
      setAuto(!v);
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    }
  };

  let lastAutoRun: { at?: string; sent?: number; failed?: number; skippedReason?: string } | null = null;
  try {
    lastAutoRun = settings.last_b2b_auto_run ? (JSON.parse(settings.last_b2b_auto_run) as typeof lastAutoRun) : null;
  } catch {
    lastAutoRun = null;
  }

  return (
    <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.03 }}>
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <MailPlus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
                Email automation — B2B sender
              </h3>
              <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
                Sends the AI pitch emails to companies from your own Gmail.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide ${
              smtpConfigured
                ? "border-[#34C759]/30 bg-[#34C759]/10 text-[#1E8E3E] dark:text-[#4ADE80]"
                : "border-border bg-muted text-neutral-500 dark:text-neutral-400"
            }`}
          >
            {smtpConfigured ? (
              <>
                <BadgeCheck className="h-3.5 w-3.5" /> Connected
              </>
            ) : (
              <>
                <CircleSlash className="h-3.5 w-3.5" /> Not connected
              </>
            )}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="smtp-user" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              Gmail address (sender)
            </Label>
            <Input
              id="smtp-user"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder="citylineproperty1@gmail.com"
              className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-pass" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              App Password (16 letters) — saved one stays until you change it
            </Label>
            <Input
              id="smtp-pass"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder={smtpConfigured ? "•••• •••• •••• •••• (saved)" : "abcd efgh ijkl mnop"}
              className="h-10 rounded-xl border-border font-mono text-[12.5px] focus-visible:ring-ring/35"
              autoComplete="new-password"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-from" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              From name
            </Label>
            <Input
              id="smtp-from"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="City Line Property"
              className="h-10 rounded-xl border-border text-[13.5px] focus-visible:ring-ring/35"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b2b-cap" className="text-[12px] text-neutral-500 dark:text-neutral-400">
              Daily email limit (protects your Gmail)
            </Label>
            <Input
              id="b2b-cap"
              type="number"
              min={1}
              max={200}
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              placeholder="25"
              className="h-10 rounded-xl border-border text-[13.5px] focus-visible:ring-ring/35"
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 sm:col-span-2">
            <div>
              <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                Auto-send every day at 10:00 AM (Pakistan time)
              </p>
              <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
                AI writes and emails the oldest NEW companies until the daily limit. You get a WhatsApp summary.
              </p>
              {lastAutoRun?.at && (
                <p className="mt-1 text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                  Last run {timeAgo(lastAutoRun.at)}
                  {typeof lastAutoRun.sent === "number"
                    ? ` — sent ${lastAutoRun.sent}${lastAutoRun.failed ? `, failed ${lastAutoRun.failed}` : ""}.`
                    : lastAutoRun.skippedReason
                      ? ` — ${lastAutoRun.skippedReason}.`
                      : "."}
                </p>
              )}
            </div>
            <Switch
              checked={auto}
              onCheckedChange={(v) => void toggleAuto(v)}
              aria-label="Toggle daily auto-send"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            onClick={() => void save()}
            disabled={saving}
            className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save email settings
          </Button>
          <Button
            onClick={() => void test()}
            disabled={testing || (!smtpConfigured && !user.trim())}
            className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_OUTLINE}`}
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send test email
          </Button>
        </div>

        <div className="mt-4 rounded-2xl border border-primary/20 bg-accent/60 p-4">
          <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-accent-foreground">
            <Info className="h-3.5 w-3.5" /> Get your App Password (free, 5 steps)
          </p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
            <li>Open <strong>myaccount.google.com</strong> → <strong>Security</strong>.</li>
            <li>Turn on <strong>2-Step Verification</strong>.</li>
            <li>Search &ldquo;<strong>App passwords</strong>&rdquo; → create one, name it &ldquo;CityLine&rdquo;.</li>
            <li>Copy the <strong>16-letter password</strong> (no spaces needed).</li>
            <li>Paste it here with your Gmail address → <strong>Save</strong> → <strong>Send test email</strong>.</li>
          </ol>
          <p className="mt-2 text-[11.5px] text-neutral-500 dark:text-neutral-400">
            Keep the limit at 25/day for the first weeks — new Gmail senders stay safe below that.
          </p>
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* ------------------------------ Contact card ------------------------------ */

const CONTACT_FIELDS: { key: keyof Settings; label: string; placeholder: string; wide?: boolean; mono?: boolean }[] = [
  { key: "whatsapp_number", label: "WhatsApp number (primary)", placeholder: "923094499940", mono: true },
  { key: "whatsapp_number_2", label: "WhatsApp number (secondary)", placeholder: "923218422109", mono: true },
  { key: "office_address", label: "Office address", placeholder: "151-C, Etihad Town Phase 1, Lahore", wide: true },
  { key: "business_email", label: "Business email", placeholder: "citylineproperty1@gmail.com", wide: true },
  { key: "office_hours", label: "Office hours", placeholder: "Mon–Sun · 10:00 AM – 8:00 PM", wide: true },
];

function ContactCard({
  api,
  settings,
  onSaved,
}: {
  api: AdminApi;
  settings: Settings;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Settings>(settings);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          whatsapp_number: form.whatsapp_number.trim(),
          whatsapp_number_2: form.whatsapp_number_2.trim(),
          office_address: form.office_address.trim(),
          business_email: form.business_email.trim(),
          office_hours: form.office_hours.trim(),
        }),
      });
      toast.success("Contact details saved");
      onSaved();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.06 }}>
      <AdminCard>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <ExternalLink className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">Contact information</h3>
            <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
              Shown across the public site (header, footer, contact page).
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {CONTACT_FIELDS.map((f) => (
            <div key={f.key} className={f.wide ? "sm:col-span-2" : undefined}>
              <Label htmlFor={`set-${f.key}`} className="text-[12px] text-neutral-500 dark:text-neutral-400">
                {f.label}
              </Label>
              <Input
                id={`set-${f.key}`}
                value={form[f.key]}
                onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                className={`mt-1.5 h-10 rounded-xl border-border text-[13.5px] focus-visible:ring-ring/35 ${f.mono ? "font-mono text-[12.5px]" : ""}`}
              />
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <Button
            onClick={() => void save()}
            disabled={saving}
            className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save contact info
          </Button>
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* ------------------------------ Area maps card ----------------------------- */

const AREA_SLOTS = AREA_GUIDES.map((g) => ({
  slug: g.slug,
  name: g.name,
  key: `area_map_${g.slug}`,
}));

function AreaMapsCard({ api }: { api: AdminApi }) {
  const [paths, setPaths] = useState<Record<string, string> | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ settings: Record<string, string> }>("/api/admin/settings")
      .then((d) => setPaths(d.settings ?? {}))
      .catch((err) => {
        if (!isAuthLoss(err)) setLoadError(errorMessage(err));
      });
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const uploadFor = async (slot: (typeof AREA_SLOTS)[number], file: File) => {
    setBusyKey(slot.key);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const up = await api<{ path: string }>("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ [slot.key]: up.path }),
      });
      toast.success(`${slot.name} map saved`);
      load();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const removeFor = async (slot: (typeof AREA_SLOTS)[number]) => {
    setBusyKey(slot.key);
    try {
      await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ [slot.key]: "" }),
      });
      toast.success(`${slot.name} map removed`);
      load();
    } catch (err) {
      if (!isAuthLoss(err)) toast.error(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.09 }}>
      <AdminCard>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <Map className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
              Society block maps
            </h3>
            <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
              Upload the official layout map for each area — it shows on that
              area&rsquo;s guide page. JPG · PNG · WebP · AVIF · PDF, up to 4.5 MB.
            </p>
          </div>
        </div>

        {loadError && (
          <p className="mt-3 rounded-2xl border border-[#E5484D]/25 bg-[#E5484D]/[0.06] px-4 py-3 text-[13px] text-[#D5303B]">
            {loadError}
          </p>
        )}

        <div className="mt-4 space-y-3">
          {AREA_SLOTS.map((slot) => {
            const path = paths?.[slot.key] || "";
            const busy = busyKey === slot.key;
            return (
              <div
                key={slot.key}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3"
              >
                <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                  {path ? (
                    path.toLowerCase().endsWith(".pdf") ? (
                      <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-accent-foreground">
                        <FileText className="h-5 w-5" />
                        <span className="text-[9px] font-bold uppercase tracking-[0.14em]">
                          PDF
                        </span>
                      </span>
                    ) : (
                      <Image
                        src={path}
                        alt={`${slot.name} block map`}
                        fill
                        sizes="96px"
                        className="object-contain"
                      />
                    )
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-neutral-300 dark:text-neutral-600">
                      <Map className="h-5 w-5" />
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-100">
                    {slot.name}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-neutral-400 dark:text-neutral-500">
                    {path
                      ? path.toLowerCase().endsWith(".pdf")
                        ? "Official PDF layout plan is live on the area page"
                        : "Official map is live on the area page"
                      : "No map yet — visitors see the live location map"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-[12.5px] font-semibold ${BRAND_OUTLINE} ${
                      busy ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {path ? "Replace" : "Upload"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif,application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadFor(slot, f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {path && (
                    <Button
                      onClick={() => void removeFor(slot)}
                      disabled={busy}
                      size="sm"
                      variant="ghost"
                      className="h-9 rounded-xl px-3 text-[12.5px] font-semibold text-[#D5303B] hover:bg-[#E5484D]/[0.08] hover:text-[#D5303B]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </AdminCard>
    </motion.section>
  );
}

/* ----------------------------- Password card ------------------------------ */

function PasswordCard({ api }: { api: AdminApi }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (next !== confirm) {
      setError("New password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/admin/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      toast.success("Password changed — use it on your next sign-in");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      if (!isAuthLoss(err)) setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    autoComplete: string
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[12px] text-neutral-500 dark:text-neutral-400">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="h-10 rounded-xl border-border pr-10 text-[13.5px] focus-visible:ring-ring/35"
          required
        />
        {id === "pw-current" && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide passwords" : "Show passwords"}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:bg-black/[0.05] dark:text-neutral-500 dark:hover:bg-white/10"
          >
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <motion.section {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.12 }}>
      <AdminCard>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <KeyRound className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">Change password</h3>
            <p className="mt-0.5 text-[12px] text-neutral-400 dark:text-neutral-500">
              Minimum 8 characters. You stay signed in on this device.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-3">
          {field("pw-current", "Current password", current, setCurrent, "current-password")}
          {field("pw-new", "New password", next, setNext, "new-password")}
          {field("pw-confirm", "Confirm new password", confirm, setConfirm, "new-password")}

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#E5484D]/[0.08] px-3.5 py-2.5 text-[12.5px] font-medium text-[#D5303B] sm:col-span-3"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end sm:col-span-3">
            <Button
              type="submit"
              disabled={busy || !current || !next || !confirm}
              className={`h-10 rounded-xl px-5 text-[13px] font-semibold ${BRAND_BTN}`}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Update password
            </Button>
          </div>
        </form>
      </AdminCard>
    </motion.section>
  );
}
