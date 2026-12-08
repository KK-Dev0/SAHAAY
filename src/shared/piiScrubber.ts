export interface KnownPiiEntities {
  persons?: string[];
  exactLocations?: string[];
  idNumbers?: string[];
}

const NON_STREET_TOKENS = new Set([
  'a', 'an', 'the', 'of', 'on', 'in', 'at', 'to', 'for', 'from', 'by', 'with',
  'and', 'or', 'down', 'up', 'along', 'near', 'into', 'onto', 'over', 'under',
  'km', 'kms', 'm', 'meter', 'meters', 'metre', 'metres', 'ft', 'feet',
  'day', 'days', 'hour', 'hours', 'min', 'mins', 'minute', 'minutes',
  'week', 'weeks', 'month', 'months', 'year', 'years',
  'rs', 'inr', 'rupee', 'rupees', 'percent', 'times',
  'student', 'students', 'person', 'persons', 'people',
  'state', 'central', 'national', 'district', 'public', 'local', 'government',
]);

const LOCALITY_LEADIN_WORDS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'our', 'your',
  'his', 'her', 'their', 'its', 'in', 'at', 'of', 'to', 'for', 'from', 'by',
  'on', 'near', 'with', 'and', 'or', 'is', 'was', 'are', 'were', 'be',
  'residing', 'living', 'located', 'resident', 'staying', 'based', 'visit',
  'visiting', 'around', 'inside', 'outside', 'address', 'location', 'area', 'locality',
]);

// Compact, domain-grounded set of non-proper descriptive modifiers that form generic
// English phrases with "colony"/"enclave" (biological, housing-type, institutional).
const GENERIC_COLONY_DESCRIPTORS = new Set([
  'bacterial', 'fungal', 'microbial', 'ant', 'bee', 'coral', 'insect', 'cell',
  'public', 'health', 'student', 'housing', 'government', 'employees', 'employee',
  'residential', 'commercial', 'industrial', 'municipal', 'former', 'british', 'penal',
]);

function isTitleWord(word: string): boolean {
  return /^[A-Z][a-zA-Z'-]*$/.test(word);
}

function splitLocalityPrefix(prefix: string, suffix: string): { leading: string[]; kept: string[] } {
  const words = prefix.trim().split(/\s+/);
  let startIdx = 0;
  while (startIdx < words.length && LOCALITY_LEADIN_WORDS.has(words[startIdx].toLowerCase())) {
    startIdx++;
  }
  // When the locality name and suffix are Title-Cased, do not absorb a preceding lowercase word
  // (e.g., "hospital Gandhi Nagar" -> keep "hospital", redact "Gandhi Nagar").
  if (
    isTitleWord(suffix) &&
    words.length - startIdx === 2 &&
    !isTitleWord(words[startIdx]) &&
    isTitleWord(words[startIdx + 1])
  ) {
    startIdx++;
  }
  return {
    leading: words.slice(0, startIdx),
    kept: words.slice(startIdx),
  };
}

/**
 * Deterministic best-effort PII scrubber for Share-Safe redaction and Lane B query hygiene.
 * Regex matching cannot guarantee 100% name/address recall; UI labels this explicitly as best-effort.
 */
export function scrubPersonalDetails(
  text: string,
  knownEntities?: KnownPiiEntities
): string {
  let out = text;

  const replaceExact = (items: string[] | undefined, token: string) => {
    if (!items) return;
    for (const item of items) {
      const cleaned = item.trim();
      if (cleaned.length < 2) continue;
      const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), token);
    }
  };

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

  // Replace known exact locations before heuristic address rules so full multi-token
  // known locations (e.g., "12 MG Road Bengaluru") are scrubbed atomically.
  replaceExact(knownEntities?.exactLocations, '[REDACTED_LOCATION]');

  // 7. Street / house / locality address fragments (conservative best-effort heuristics).
  // Limitations: unnumbered bare street names without a residential suffix or Lane A
  // exactLocations entry (e.g., "MG Road" alone) remain inherently ambiguous with
  // ordinary civic terms and rely on Lane A knownEntities.exactLocations for recall.

  // 7a. Prefix unit, house, flat, plot, door, apartment, sector, block, ward, lane,
  // or numbered road/street identifiers (requires word boundary, whitespace, and numeric/unit ID).
  out = out.replace(
    /\b(?:H\.?\s*No\.?\s*[A-Za-z0-9][A-Za-z0-9/-]*|(?:House|Flat|Plot|Door|Apartment|Apt\.?|Sector|Block|Ward|Lane|Street|St\.|Road|Rd\.?)\s+(?:(?:No\.?|#)\s*[A-Za-z0-9][A-Za-z0-9/-]*|[A-Za-z]{0,2}[-/]?\d+[A-Za-z0-9/-]*))/gi,
    '[REDACTED_ADDRESS]'
  );

  // 7b. Single-letter residential/campus zone codes (e.g., "Block C", "Sector B", "Wing A")
  // bounded by punctuation or end of line so prose like "block a card" is never matched.
  out = out.replace(
    /\b(?:Block|Sector|Wing|Tower)\s+[A-Za-z](?=\s*(?:[,.;:)\]\n]|$))/gi,
    '[REDACTED_ADDRESS]'
  );

  // 7c. Postfix numbered street addresses (e.g., "12 MG Road", "45 Park Street", "221B Baker St.")
  // excluding 4-digit years and common non-address prose words.
  out = out.replace(
    /\b(?!(?:19|20)\d{2}\b)(\d{1,4}(?:[/-]\d{1,4})?[A-Za-z]?)\s+([A-Za-z0-9'.-]+(?:\s+[A-Za-z0-9'.-]+){0,2})\s+(?:Road|Rd\.?|Street|St\.|Lane|Marg|Avenue|Ave\.?)(?=$|[\s,.;:)\]])(?!\s+(?:transport|safety|accident|tax|map|block)\b)/gi,
    (fullMatch, _num, middle: string) => {
      const tokens = middle.trim().split(/\s+/);
      if (tokens.some((t) => NON_STREET_TOKENS.has(t.toLowerCase()))) {
        return fullMatch;
      }
      return '[REDACTED_ADDRESS]';
    }
  );

  // 7d. Postfix named Indian residential localities (best-effort):
  // Split dedicated South Asian locality suffixes (Nagar/Vihar) from common English nouns
  // (Colony/Enclave). Ambiguity note: residential colonies whose literal names reuse generic
  // descriptive words (e.g., "Government Employees Colony") or bare lowercase colony phrases
  // without address context are intentionally not heuristic-redacted to avoid corrupting
  // ordinary civic/medical prose; they rely on Layer 2 (knownEntities.exactLocations).

  // 7d-i. Dedicated South Asian locality suffixes (e.g., "Gandhi Nagar", "Anna Nagar", "Nehru Vihar"),
  // excluding municipal governance bodies ("Nagar Palika", "Nagar Nigam", etc.).
  out = out.replace(
    /\b([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*)?)\s+(Nagar|Vihar)\b(?!\s+(?:nigam|palika|parishad|panchayat|corporation|municipality)\b)/gi,
    (fullMatch, prefix: string, suffix: string) => {
      const { leading, kept } = splitLocalityPrefix(prefix, suffix);
      if (kept.length === 0 || kept.some((w) => LOCALITY_LEADIN_WORDS.has(w.toLowerCase()))) {
        return fullMatch;
      }
      return leading.length > 0 ? `${leading.join(' ')} [REDACTED_ADDRESS]` : '[REDACTED_ADDRESS]';
    }
  );

  // 7d-ii. Common-noun locality suffixes ("Colony", "Enclave"): require proper-noun Title Case
  // (e.g., "Indiranagar Colony", "New Town Enclave") OR explicit preceding address context
  // (e.g., after "[REDACTED_ADDRESS]," or "residing in"), while rejecting generic descriptive
  // modifiers and pre-nominal head nouns (e.g., "residential colony development").
  out = out.replace(
    /\b([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*)?)\s+(Colony|Enclave)\b(?!\s+(?:development|count|growth|formation|scheme|project|planning|policy|management)\b)/gi,
    (fullMatch, prefix: string, suffix: string, offset: number, whole: string) => {
      const { leading, kept } = splitLocalityPrefix(prefix, suffix);
      if (
        kept.length === 0 ||
        kept.some(
          (w) =>
            LOCALITY_LEADIN_WORDS.has(w.toLowerCase()) ||
            GENERIC_COLONY_DESCRIPTORS.has(w.toLowerCase())
        )
      ) {
        return fullMatch;
      }

      const isProperNounForm = isTitleWord(suffix) && kept.every((w) => isTitleWord(w));
      const beforeMatch = whole.slice(Math.max(0, offset - 40), offset);
      const immediateContext =
        beforeMatch + (leading.length > 0 ? `${leading.join(' ')} ` : '');
      const hasAddressContext =
        /(?:\[REDACTED_ADDRESS\]\s*,\s*|(?:residing|living|staying|located)\s+(?:in|at)\s+|address\s*:\s*)$/i.test(
          immediateContext
        );

      if (!isProperNounForm && !hasAddressContext) {
        return fullMatch;
      }
      return leading.length > 0 ? `${leading.join(' ')} [REDACTED_ADDRESS]` : '[REDACTED_ADDRESS]';
    }
  );

  // 8. Strip explicit Lane A extracted ID_NUMBER and PERSON entities
  replaceExact(knownEntities?.idNumbers, '[REDACTED_ID]');
  replaceExact(knownEntities?.persons, '[REDACTED_NAME]');

  return out;
}
