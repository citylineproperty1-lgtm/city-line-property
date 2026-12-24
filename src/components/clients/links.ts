/** Small client-side link helpers for the department UI. */

/** tel: + wa.me links from a normalized phone (digits with country code). */
export function whatsappLinkSafe(normalizedPhone: string): string {
  return `https://wa.me/${normalizedPhone.replace(/\D/g, "")}`;
}
