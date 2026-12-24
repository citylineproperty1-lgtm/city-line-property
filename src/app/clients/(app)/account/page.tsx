"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtKarachi } from "@/lib/clients/time";
import type { MeInfo } from "@/lib/clients/types";

/** My Account (spec §3/§12): identity, effective permissions, change password. */
export default function AccountPage() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/clients/auth/me")
      .then(async (r) => (r.ok ? setMe((await r.json()) as MeInfo) : undefined))
      .catch(() => undefined);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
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
      } else {
        setOk("Password changed successfully.");
        setCurrent("");
        setNext("");
        setConfirm("");
        const m = await fetch("/api/clients/auth/me");
        if (m.ok) setMe((await m.json()) as MeInfo);
      }
    } catch {
      setError("Network error — please try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-xl font-bold tracking-tight text-foreground">My Account</h1>

      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Profile</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          {me ? (
            <>
              <p className="text-foreground"><span className="text-muted-foreground">Name: </span>{me.name}</p>
              <p className="text-foreground"><span className="text-muted-foreground">Login ID: </span>{me.loginId}</p>
              <p>
                <Badge variant="outline" className={me.role === "ADMIN" ? "bg-primary/10 text-primary" : ""}>{me.role}</Badge>
                {me.readAll ? <Badge variant="outline" className="ml-2">Team-wide read</Badge> : null}
                {me.editAll ? <Badge variant="outline" className="ml-2">Edit-any record</Badge> : null}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Loading…</p>
          )}
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader className="pb-2"><CardTitle className="text-base">Change password</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pw-cur">Current password</Label>
              <Input id="pw-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-new">New password (min 8 characters)</Label>
              <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-confirm">Confirm new password</Label>
              <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
            {ok ? <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">{ok}</p> : null}
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</Button>
          </form>
        </CardContent>
      </Card>

      <p className="text-center text-[11px] text-muted-foreground">
        Sessions last 1 day per device · Sign-out revokes the session server-side · All actions are audit-logged
      </p>
      <p className="text-center text-[11px] text-muted-foreground">{me ? `Last loaded ${fmtKarachi(new Date())}` : ""}</p>
    </div>
  );
}
