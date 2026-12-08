import * as z from 'zod';
import type { Action, CaseRecord, ToolId } from '../../shared/schemas.js';
import { scrubPersonalDetails, type KnownPiiEntities } from '../../shared/piiScrubber.js';
import { getVerifiedHelplines } from '../config/helplines.js';
import { isOfficialAllowlistHostname, isSafePublicHttpsUrl } from './redirectResolver.js';

export const LANE_A_LOCAL_TOOLS = new Set<ToolId>([
  'copy_text',
  'download_summary',
  'print_summary',
  'prepare_draft',
]);

export const ALLOWED_TOOLS = new Set<ToolId>([
  'copy_text',
  'download_summary',
  'print_summary',
  'open_official_site',
  'open_phone_link',
  'prepare_draft',
]);

export const PHASE1_ALLOWED_TOOLS = ALLOWED_TOOLS;

export const ToolExecuteRequestSchema = z.object({
  toolId: z.string().min(1),
  actionId: z.string().optional(),
  redact: z.boolean().default(true),
  format: z.enum(['txt', 'md']).optional(),
  draftText: z.string().max(20_000).optional(),
  evidenceId: z.string().optional(),
  targetUrl: z.string().max(2000).optional(),
  targetNumber: z.string().max(40).optional(),
  userConfirmedOpen: z.boolean().optional(),
});

export interface AuditLogEntry {
  timestamp: string;
  event: 'TOOL_EXECUTED' | 'TOOL_BLOCKED';
  caseId: string;
  toolId: string;
  reason?: string;
}

export function buildSummaryText(
  caseRecord: CaseRecord,
  options: { format: 'txt' | 'md'; redact: boolean; knownEntities?: KnownPiiEntities }
): string {
  const applyRedact = (s: string) =>
    options.redact ? scrubPersonalDetails(s, options.knownEntities) : s;

  const lines: string[] = [];
  if (options.format === 'md') {
    lines.push(`# SAHAAY Case Summary`);
    lines.push(`- **Case ID:** ${caseRecord.caseId}`);
    lines.push(`- **Language:** ${caseRecord.selectedLanguage}`);
    lines.push(`- **Urgency (Navigation Aid Only):** ${caseRecord.urgency.level}`);
    lines.push(
      `- **Verification Status:** ${
        caseRecord.groundingState === 'AVAILABLE'
          ? 'Grounded'
          : 'Live verification was not performed'
      }`
    );
    lines.push('');
    lines.push(`## Plain-Language Summary`);
    lines.push(applyRedact(caseRecord.summary));
    lines.push('');
    lines.push(`## Documented Facts`);
    if (caseRecord.facts.length === 0) {
      lines.push(`- None extracted.`);
    } else {
      for (const f of caseRecord.facts) {
        lines.push(
          `- **${applyRedact(f.label)}:** ${applyRedact(f.value)} (${f.sourceType}${
            f.sourcePage ? ` p.${f.sourcePage}` : ''
          }, ${f.uncertainty})`
        );
      }
    }
    if (caseRecord.missingInformation.length > 0) {
      lines.push('');
      lines.push(`## Missing Information`);
      for (const m of caseRecord.missingInformation) {
        lines.push(`- ${applyRedact(m)}`);
      }
    }
    if (caseRecord.evidence.length > 0) {
      lines.push('');
      lines.push(`## Evidence Verification`);
      for (const ev of caseRecord.evidence) {
        lines.push(
          `- **${ev.claim}** [${ev.status}${ev.stale ? ', STALE' : ''}]: ${ev.sourceTitle} (${
            ev.canonicalUrl ?? 'no external URL'
          }, retrieved ${ev.retrievedAt}) — ${ev.limitations}`
        );
      }
    }
    if (caseRecord.actions.length > 0) {
      lines.push('');
      lines.push(`## Action Plan`);
      for (const a of caseRecord.actions) {
        lines.push(`- **[${a.bucket}] ${applyRedact(a.title)}:** ${applyRedact(a.description)}`);
      }
    }
  } else {
    lines.push(`SAHAAY CASE SUMMARY`);
    lines.push(`Case ID: ${caseRecord.caseId}`);
    lines.push(`Language: ${caseRecord.selectedLanguage}`);
    lines.push(`Urgency (Navigation Aid Only): ${caseRecord.urgency.level}`);
    lines.push(
      `Verification: ${
        caseRecord.groundingState === 'AVAILABLE'
          ? 'Grounded'
          : 'Live verification was not performed'
      }`
    );
    lines.push('');
    lines.push(`SUMMARY:`);
    lines.push(applyRedact(caseRecord.summary));
    lines.push('');
    lines.push(`DOCUMENTED FACTS:`);
    for (const f of caseRecord.facts) {
      lines.push(`- ${applyRedact(f.label)}: ${applyRedact(f.value)} [${f.sourceType}, ${f.uncertainty}]`);
    }
    lines.push('');
    lines.push(`ACTION PLAN:`);
    for (const a of caseRecord.actions) {
      lines.push(`- [${a.bucket}] ${applyRedact(a.title)}: ${applyRedact(a.description)}`);
    }
  }

  return lines.join('\n');
}

const MAX_AUDIT_LOG_ENTRIES = 500;

export class ToolRegistry {
  private readonly auditLog: AuditLogEntry[] = [];

  private recordAudit(entry: AuditLogEntry): void {
    if (this.auditLog.length >= MAX_AUDIT_LOG_ENTRIES) {
      this.auditLog.shift();
    }
    this.auditLog.push(entry);
  }

  public purgeCaseAudit(caseId: string): void {
    for (let i = this.auditLog.length - 1; i >= 0; i--) {
      if (this.auditLog[i].caseId === caseId) {
        this.auditLog.splice(i, 1);
      }
    }
  }

  public getAuditLog(): readonly AuditLogEntry[] {
    return this.auditLog;
  }

  public execute(
    caseRecord: CaseRecord,
    rawInput: unknown,
    knownEntities?: KnownPiiEntities
  ):
    | {
        ok: true;
        toolId: ToolId;
        content: string;
        mimeType?: string;
        filename?: string;
        updatedAction?: Action;
      }
    | { ok: false; statusCode: number; error: string } {
    const parsed = ToolExecuteRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      this.recordAudit({
        timestamp: new Date().toISOString(),
        event: 'TOOL_BLOCKED',
        caseId: caseRecord.caseId,
        toolId: 'invalid',
        reason: 'Schema validation failed',
      });
      return {
        ok: false,
        statusCode: 400,
        error: 'Invalid tool execution request.',
      };
    }

    const {
      toolId,
      actionId,
      redact,
      format,
      draftText,
      evidenceId,
      targetUrl,
      targetNumber,
      userConfirmedOpen,
    } = parsed.data;
    if (!ALLOWED_TOOLS.has(toolId as ToolId)) {
      this.recordAudit({
        timestamp: new Date().toISOString(),
        event: 'TOOL_BLOCKED',
        caseId: caseRecord.caseId,
        toolId,
        reason: 'Tool not in closed ToolRegistry allowlist',
      });
      return {
        ok: false,
        statusCode: 403,
        error: `Blocked: tool "${toolId}" is not permitted by server policy.`,
      };
    }

    const validToolId = toolId as ToolId;
    if (validToolId === 'open_official_site') {
      if (!userConfirmedOpen) {
        this.recordAudit({
          timestamp: new Date().toISOString(),
          event: 'TOOL_BLOCKED',
          caseId: caseRecord.caseId,
          toolId: validToolId,
          reason: 'Explicit user confirmation of destination URL is required before opening.',
        });
        return {
          ok: false,
          statusCode: 403,
          error: 'Confirm the full destination URL before opening an official site.',
        };
      }

      const evidenceMatch = caseRecord.evidence.find(
        (ev) =>
          (evidenceId ? ev.id === evidenceId : true) &&
          (targetUrl ? ev.canonicalUrl === targetUrl : ev.canonicalUrl !== null)
      );

      const candidateUrl = evidenceMatch?.canonicalUrl ?? null;
      const safety = candidateUrl ? isSafePublicHttpsUrl(candidateUrl) : { safe: false };
      if (
        !evidenceMatch ||
        !candidateUrl ||
        !evidenceMatch.isOfficialDomain ||
        !safety.safe ||
        !safety.url ||
        !isOfficialAllowlistHostname(safety.url.hostname)
      ) {
        this.recordAudit({
          timestamp: new Date().toISOString(),
          event: 'TOOL_BLOCKED',
          caseId: caseRecord.caseId,
          toolId: validToolId,
          reason:
            'Target URL is missing from verified official grounding evidence or failed official domain allowlist.',
        });
        return {
          ok: false,
          statusCode: 403,
          error:
            'Blocked: open_official_site only allows canonical URLs verified from grounding metadata on the official domain allowlist.',
        };
      }

      this.recordAudit({
        timestamp: new Date().toISOString(),
        event: 'TOOL_EXECUTED',
        caseId: caseRecord.caseId,
        toolId: validToolId,
      });
      return {
        ok: true,
        toolId: validToolId,
        content: candidateUrl,
      };
    }

    if (validToolId === 'open_phone_link') {
      if (!userConfirmedOpen) {
        this.recordAudit({
          timestamp: new Date().toISOString(),
          event: 'TOOL_BLOCKED',
          caseId: caseRecord.caseId,
          toolId: validToolId,
          reason: 'User tap confirmation required before activating tel: URI.',
        });
        return {
          ok: false,
          statusCode: 403,
          error: 'Explicit user tap confirmation is required; SAHAAY never auto-dials.',
        };
      }

      const normalizedRequested = (targetNumber ?? '').replace(/[\s()]/g, '');
      const verifiedMatch = getVerifiedHelplines().find(
        (h) => h.number.replace(/[\s()]/g, '') === normalizedRequested
      );
      if (!verifiedMatch) {
        this.recordAudit({
          timestamp: new Date().toISOString(),
          event: 'TOOL_BLOCKED',
          caseId: caseRecord.caseId,
          toolId: validToolId,
          reason: 'Requested phone number is not in the static verified helpline config.',
        });
        return {
          ok: false,
          statusCode: 403,
          error:
            'Blocked: open_phone_link only permits verified emergency numbers from the static helpline config.',
        };
      }

      this.recordAudit({
        timestamp: new Date().toISOString(),
        event: 'TOOL_EXECUTED',
        caseId: caseRecord.caseId,
        toolId: validToolId,
      });
      return {
        ok: true,
        toolId: validToolId,
        content: `tel:${verifiedMatch.number}`,
      };
    }

    this.recordAudit({
      timestamp: new Date().toISOString(),
      event: 'TOOL_EXECUTED',
      caseId: caseRecord.caseId,
      toolId: validToolId,
    });

    if (validToolId === 'copy_text' || validToolId === 'print_summary') {
      const content = buildSummaryText(caseRecord, {
        format: 'txt',
        redact,
        knownEntities,
      });
      return { ok: true, toolId: validToolId, content };
    }

    if (validToolId === 'download_summary') {
      const fmt = format ?? 'txt';
      const content = buildSummaryText(caseRecord, {
        format: fmt,
        redact,
        knownEntities,
      });
      return {
        ok: true,
        toolId: 'download_summary',
        content,
        mimeType: fmt === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
        filename: `sahaay-summary-${caseRecord.caseId.slice(0, 8)}.${fmt}`,
      };
    }

    // prepare_draft: local editable draft only, never transmitted
    const baseDraft =
      draftText ??
      (caseRecord.actions.find((a) => a.id === actionId && a.toolId === 'prepare_draft')
        ?.toolInput.draftText as string | undefined) ??
      'Subject: Civic Notice Response\n\nRespected Sir/Madam,\n\n[Write your reply here]\n';
    const content = redact ? scrubPersonalDetails(baseDraft, knownEntities) : baseDraft;

    const matchingAction = caseRecord.actions.find((a) => a.id === actionId);
    const updatedAction = matchingAction
      ? {
          ...matchingAction,
          status: 'DONE_LOCAL' as const,
          toolInput: { ...matchingAction.toolInput, draftText: content },
        }
      : undefined;

    return { ok: true, toolId: 'prepare_draft', content, updatedAction };
  }
}
