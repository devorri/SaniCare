export function formatPeso(amount: number): string {
  return `₱${amount.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function generateRandomRfidUid(): string {
  const hex = () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .toUpperCase()
      .padStart(2, '0');
  return `${hex()}:${hex()}:${hex()}:${hex()}`;
}

/** Generates a 13-digit numeric GCash Reference ID */
export function generateSampleGcashRef(): string {
  return Array.from({ length: 13 }, (_, idx) =>
    idx === 0 ? String(Math.floor(Math.random() * 9) + 1) : String(Math.floor(Math.random() * 10)),
  ).join('');
}

/**
 * Normalizes any RFID input into uppercase colon-separated hex (e.g. "e47a2b91" or "e4-7a-2b-91" -> "E4:7A:2B:91")
 * so it matches ESP32 MFRC522 hex output consistently.
 */
export function normalizeRfid(raw: string): string {
  const stripped = raw.trim().toUpperCase().replace(/[^0-9A-F]/g, '');
  if (!stripped) return raw.trim().toUpperCase();
  const pairs = stripped.match(/.{1,2}/g);
  return pairs ? pairs.join(':') : stripped;
}

/** Validates standard MFRC522 colon-separated hex UID (4-byte, 7-byte, or 10-byte, e.g. E4:7A:2B:91) */
export function isValidRfidUid(uid: string): boolean {
  return /^([0-9A-F]{2}:){3,9}[0-9A-F]{2}$/.test(uid);
}

/** Strips non-digits and checks exact 13-digit GCash Reference ID */
export function normalizeGcashRef(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function isValidGcashRef(ref: string): boolean {
  return /^\d{13}$/.test(ref);
}
