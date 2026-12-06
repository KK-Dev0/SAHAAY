export interface KnownPiiEntities {
  persons?: string[];
  exactLocations?: string[];
  idNumbers?: string[];
}

/**
 * Deterministic best-effort PII scrubber for Share-Safe redaction and Lane B query hygiene.
 * Regex matching cannot guarantee 100% name recall; UI labels this explicitly as best-effort.
 */
export function scrubPersonalDetails(
  text: string,
  knownEntities?: KnownPiiEntities
): string {
  let out = text;

  // 1. Emails
  out = out.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[REDACTED_EMAIL]'
  );

  // 2. GSTIN (15 chars: 2 digits + PAN + 1 + Z + 1)
  out = out.replace(
    /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g,
    '[REDACTED_GSTIN]'
  );

  // 3. PAN (10 chars: 5 letters + 4 digits + 1 letter)
  out = out.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[REDACTED_PAN]');

  // 4. 12-digit Aadhaar-like numbers (grouped or contiguous)
  out = out.replace(
    /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g,
    '[REDACTED_AADHAAR]'
  );

  // 5. Indian phone numbers (+91 or 0 prefix or 10-digit mobile starting 6-9)
  out = out.replace(
    /(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g,
    '[REDACTED_PHONE]'
  );

  // 6. Indian 6-digit PIN codes when preceded by PIN / pincode / postal context or comma-space
  out = out.replace(
    /\b(?:PIN|Pin|pin|Pincode|pincode|PIN Code)[\s:-]*([1-9]\d{5})\b/g,
    'PIN [REDACTED_PIN]'
  );
  out = out.replace(/,\s*([1-9]\d{5})\b/g, ', [REDACTED_PIN]');

  // 7. Street / house address fragments (best-effort)
  out = out.replace(
    /\b(?:House|Flat|Plot|Door|H\.No\.?|Apartment|Apt|Sector|Block|Ward|Lane|Street|St\.?|Road|Rd\.?|Nagar|Colony)\s*(?:No\.?\s*)?[A-Za-z0-9/-]+(?:\s+[A-Za-z0-9/-]+){0,3}/gi,
    '[REDACTED_ADDRESS]'
  );

  // 8. Strip explicit Lane A extracted PERSON, LOCATION_EXACT, ID_NUMBER entities
  const replaceExact = (items: string[] | undefined, token: string) => {
    if (!items) return;
    for (const item of items) {
      const cleaned = item.trim();
      if (cleaned.length < 2) continue;
      const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), token);
    }
  };

  replaceExact(knownEntities?.idNumbers, '[REDACTED_ID]');
  replaceExact(knownEntities?.exactLocations, '[REDACTED_LOCATION]');
  replaceExact(knownEntities?.persons, '[REDACTED_NAME]');

  return out;
}
