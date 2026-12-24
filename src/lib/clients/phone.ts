/**
 * Pakistani + international phone normalization for the Client Department.
 * Normalized form is used for storage/duplicate detection/search; a readable
 * display form is kept alongside (spec §5).
 */

export interface PhoneResult {
  ok: boolean;
  /** normalized digits only, e.g. 923094499940 (PK) or 14155551234 (intl) */
  e164: string;
  /** readable display, e.g. 0309 4499940 or +1 415 555 1234 */
  display: string;
  error?: string;
}

/** Strip everything except digits and a leading +. */
function digits(input: string): string {
  return input.replace(/[^\d]/g, "");
}

/**
 * Normalize a phone number:
 *  - 03XX XXXXXXX / 3XX-XXXXXXX  → 92 3XX XXXXXXX (Pakistani mobile)
 *  - +92 … / 92 … / 0092 …       → 92 …
 *  - 00<country>… / +<country>…  → <country>… (international, 8–15 digits)
 * Landline PK numbers (02/04/05… with area code) are accepted as-is with
 * country prefix if they clearly start with an area code.
 */
export function normalizePhone(input: string): PhoneResult {
  const raw = (input || "").trim();
  if (!raw) return { ok: false, e164: "", display: "", error: "Phone number is required" };

  let d = digits(raw);
  if (!d) return { ok: false, e164: "", display: "", error: "Phone number can contain digits only" };

  // 00 international prefix → drop it
  if (d.startsWith("00")) d = d.slice(2);

  // Pakistani mobile: 03XX XXXXXXX (11 digits) or 3XXXXXXXXX (10 digits)
  if (/^0?3\d{9}$/.test(d) && d.length >= 10 && d.length <= 11) {
    const subscriber = d.replace(/^0/, ""); // 3XXXXXXXXX
    const e164 = `92${subscriber}`;
    return { ok: true, e164, display: `0${subscriber.slice(0, 3)} ${subscriber.slice(3)}` };
  }

  // Already has 92 country code (12 digits starting 92) — must be a mobile 3XX…
  if (d.length === 12 && d.startsWith("92")) {
    const subscriber = d.slice(2);
    if (/^3\d{9}$/.test(subscriber)) {
      return { ok: true, e164: d, display: `0${subscriber.slice(0, 3)} ${subscriber.slice(3)}` };
    }
    // 92 landline (e.g. 9242…) — accept, display with +
    return { ok: true, e164: d, display: `+${d}` };
  }

  // + prefix international (including +92 handled above when digits kept the +)
  if (raw.startsWith("+") || raw.startsWith("00")) {
    if (d.length < 8 || d.length > 15) {
      return { ok: false, e164: "", display: "", error: "International number must have 8–15 digits" };
    }
    return { ok: true, e164: d, display: `+${d}` };
  }

  // Pakistani landline with area code, e.g. 042 3xxxxxxx (10-11 digits starting 0)
  if (/^0[2-4,9]\d{8,9}$/.test(d)) {
    const e164 = `92${d.slice(1)}`;
    return { ok: true, e164, display: d };
  }

  // Bare local number without country code (8–10 digits) — treat as Pakistan mobile if 3XX
  if (/^3\d{9}$/.test(d)) {
    const e164 = `92${d}`;
    return { ok: true, e164, display: `0${d.slice(0, 3)} ${d.slice(3)}` };
  }

  return {
    ok: false,
    e164: "",
    display: "",
    error: "Enter a valid Pakistani mobile (03XX-XXXXXXX) or international number (+…)",
  };
}

/** Fuzzy search key: last 9 digits — "0300-1234567" and "+92 300 1234567" both hit. */
export function phoneSearchKey(normalized: string): string {
  return normalized.length > 9 ? normalized.slice(-9) : normalized;
}

/** WhatsApp deep link from a normalized number. */
export function whatsappLink(normalized: string): string {
  return `https://wa.me/${normalized}`;
}
