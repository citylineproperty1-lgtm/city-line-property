import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/clients/auth";
import { DeptShell, ForcedPasswordChange } from "@/components/clients/shell";

/**
 * Guarded shell for every /clients/* page except the login screen.
 * Server-side session verification happens HERE (signature + revocation +
 * active account re-read) and again in every API — a stolen or stale cookie
 * cannot render a single record. Private module: noindex.
 */
export const metadata: Metadata = {
  title: "Client Department",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function ClientsAppLayout({ children }: { children: React.ReactNode }) {
  const staff = await getSessionStaff();
  if (!staff) redirect("/clients/login");

  // First login / admin password reset → the ONLY screen is "change password".
  if (staff.mustChangePassword) {
    return <ForcedPasswordChange name={staff.name} />;
  }

  return <DeptShell staff={{ id: staff.id, name: staff.name, role: staff.role }}>{children}</DeptShell>;
}
