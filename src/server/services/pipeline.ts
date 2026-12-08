import crypto from 'node:crypto';
import * as z from 'zod';
import {
  CaseSchema,
  LanguageCodeSchema,
  SCHEMA_VERSION,
  type Action,
  type Attachment,
  type CaseRecord,
  type ClarificationQuestion,
  type Contradiction,
  type Domain,
  type Fact,
  type LaneAOutput,
  type SafetyNotice,
  type SourceType,
  type TimelineEvent,
  type UrgencyLevel,
  type VoiceTranscript,
} from '../../shared/schemas.js';
import {
  applyUrgencyFloor,
  evaluateDeterministicTriage,
  maxUrgency,
  type TriageInputItem,
} from '../../shared/triage.js';
import type { KnownPiiEntities } from '../../shared/piiScrubber.js';
import type { ServerConfig } from '../config/env.js';
import { extractUpstreamHttpStatus, type LlmClient } from './llmClient.js';
import { sanitizeAttachment, type SanitizedAttachmentPayload } from './mediaHygiene.js';
import { LANE_A_LOCAL_TOOLS } from './toolRegistry.js';
import { buildVerificationProposals } from './claimTemplates.js';
import { applyPhase4DomainGuardrails } from './domainGuardrails.js';

export const IncomingAttachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  declaredMime: z.string().max(128).default(''),
  base64Data: z.string().min(1),
  caption: z.string().max(500).optional(),
});

export const AnalyzeCaseRequestSchema = z.object({
  selectedLanguage: LanguageCodeSchema,
  jurisdiction: z.string().max(120).nullable().default('India'),
  text: z.string().max(30_000).default(''),
  adultConfirmed: z.literal(true),
  pilotConsentConfirmed: z.boolean().optional(),
  attachments: z.array(IncomingAttachmentSchema).max(6).default([]),
});

export type AnalyzeCaseRequest = z.infer<typeof AnalyzeCaseRequestSchema>;

interface ProcessedAttachment {
  attachmentMeta: Attachment;
  sanitized?: SanitizedAttachmentPayload;
  caption?: string;
  voiceTranscript?: VoiceTranscript;
  laneA?: LaneAOutput;
}

function buildSelfHarmBypassCase(params: {
  caseId: string;
  nowIso: string;
  input: AnalyzeCaseRequest;
  attachments: Attachment[];
  voiceTranscripts: VoiceTranscript[];
  ruleBasedLevel: UrgencyLevel;
  reasons: string[];
  safetyNotices: SafetyNotice[];
  summaryOriginalLanguage: string;
}): PipelineRunResult {
  const selfHarmCase = CaseSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    caseId: params.caseId,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
    selectedLanguage: params.input.selectedLanguage,
    jurisdiction: params.input.jurisdiction,
    groundingState: 'SKIPPED',
    attachments: params.attachments,
    voiceTranscripts: params.voiceTranscripts,
    intent: {
      primary: 'Immediate crisis support',
      secondary: [],
    },
    domains: ['OTHER'],
    summary:
      'SAHAAY detected crisis language indicating you may be going through a very difficult moment. Ordinary document planning was paused so you can access immediate support.',
    summaryOriginalLanguage: params.summaryOriginalLanguage,
    urgency: {
      level: 'POTENTIAL_IMMEDIATE_DANGER',
      ruleBasedLevel: params.ruleBasedLevel,
      modelSuggestedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
      floorApplied: false,
      reasons: params.reasons,
    },
    facts: [],
    timeline: [],
    missingInformation: [],
    contradictions: [],
    evidence: [],
    actions: [
      {
        id: crypto.randomUUID(),
        title: 'Copy crisis support summary',
        description:
          'Copy a calm summary to share with a trusted family member, friend, or counselor.',
        reason: 'Reaching out to a trusted person or trained counselor can help right now.',
        bucket: 'DO_NOW',
        toolId: 'copy_text',
        toolInput: {},
        factIds: [],
        evidenceIds: [],
        approvalRequired: false,
        stale: false,
        status: 'PROPOSED',
      },
    ],
    clarificationQuestions: [],
    safetyNotices: params.safetyNotices,
    lastChangeSummary: null,
  });
  return {
    caseRecord: selfHarmCase,
    knownPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
  };
}

function isPropagatableUpstreamError(err: unknown): boolean {
  const status = extractUpstreamHttpStatus(err);
  if (status === 429 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.startsWith('LLM_UNCONFIGURED:') ||
    /\b429\b|RESOURCE_EXHAUSTED|\b50[234]\b|UNAVAILABLE|DEADLINE_EXCEEDED/i.test(msg)
  );
}

function sanitizeAttachmentFailureMessage(err: unknown): string {
  const status = extractUpstreamHttpStatus(err);
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (msg.startsWith('LLM_UNCONFIGURED:')) {
    return 'The AI analysis service is currently unavailable. Please contact the operator.';
  }
  if (status === 429 || /\b429\b|RESOURCE_EXHAUSTED/i.test(msg)) {
    return 'AI service rate limit or quota reached (429) while reading this file. Please wait a moment and try again.';
  }
  if (status === 503 || /\b503\b|UNAVAILABLE/i.test(msg)) {
    return 'AI analysis service was temporarily busy (503) while reading this file. Please try again shortly.';
  }
  if (status === 502 || status === 504 || /\b50[24]\b/i.test(msg)) {
    return 'AI analysis service encountered a temporary upstream error while reading this file. Please try again.';
  }
  if (msg.trim().startsWith('{') && msg.trim().endsWith('}')) {
    return 'Could not analyze this attachment due to an upstream processing error.';
  }
  return msg.slice(0, 260);
}

export interface PipelineRunResult {
  caseRecord: CaseRecord;
  knownPiiEntities: KnownPiiEntities;
}

export async function runPhase1Pipeline(
  input: AnalyzeCaseRequest,
  deps: {
    config: ServerConfig;
    llmClient: LlmClient;
    signal?: AbortSignal;
  }
): Promise<PipelineRunResult> {
  const nowIso = new Date().toISOString();
  const caseId = crypto.randomUUID();
  const trimmedText = input.text.trim();

  if (!trimmedText && input.attachments.length === 0) {
    throw new Error('EMPTY_CASE: Please enter text or attach at least one image or PDF.');
  }

  // Stage 1: Normalize & Media Hygiene (per-attachment failure isolation)
  const processedAttachments: ProcessedAttachment[] = [];
  for (const rawAtt of input.attachments) {
    const attId = crypto.randomUUID();
    let rawBuf: Buffer | null = null;
    try {
      const cleanB64 = rawAtt.base64Data.replace(/^data:[^;]+;base64,/, '');
      rawBuf = Buffer.from(cleanB64, 'base64');
      const sanitized = await sanitizeAttachment(rawBuf, rawAtt.declaredMime, {
        maxImageBytes: deps.config.maxImageBytes,
        maxPdfBytes: deps.config.maxPdfBytes,
        maxAudioBytes: deps.config.maxAudioBytes,
        maxBase64RequestBytes: deps.config.maxBase64RequestBytes,
      });
      processedAttachments.push({
        attachmentMeta: {
          id: attId,
          kind: sanitized.kind,
          filename: rawAtt.filename,
          mime: sanitized.mime,
          size: sanitized.rawSize,
          status: 'READY',
          pageCount: null,
          error: null,
        },
        sanitized,
        caption: rawAtt.caption,
      });
    } catch (err) {
      const lowerName = rawAtt.filename.toLowerCase();
      const lowerMime = rawAtt.declaredMime.toLowerCase();
      const guessedKind =
        lowerMime.startsWith('audio/') || /\.(webm|mp4|m4a|wav|ogg|mp3)$/.test(lowerName)
          ? 'VOICE'
          : lowerMime.includes('pdf') || lowerName.endsWith('.pdf')
            ? 'PDF'
            : 'IMAGE';
      processedAttachments.push({
        attachmentMeta: {
          id: attId,
          kind: guessedKind,
          filename: rawAtt.filename,
          mime: rawAtt.declaredMime || 'application/octet-stream',
          size: rawBuf ? rawBuf.byteLength : 0,
          status: 'FAILED',
          pageCount: null,
          error: (err as Error).message,
        },
      });
    } finally {
      // Discard raw binary buffer immediately
      rawBuf = null;
    }
  }

  // Stage 2 (Execution Point 2): Deterministic triage on raw LIVE_USER text before LLM
  const liveTriage = evaluateDeterministicTriage(
    trimmedText ? [{ text: trimmedText, origin: 'LIVE_USER' }] : []
  );

  // Strict Rule: Self-harm triggers in live input bypass ordinary civic planning
  if (liveTriage.liveSelfHarmTriggered) {
    for (const p of processedAttachments) {
      p.sanitized = undefined;
    }
    return buildSelfHarmBypassCase({
      caseId,
      nowIso,
      input,
      attachments: processedAttachments.map((p) => p.attachmentMeta),
      voiceTranscripts: [],
      ruleBasedLevel: liveTriage.ruleBasedLevel,
      reasons: liveTriage.reasons,
      safetyNotices: liveTriage.safetyNotices,
      summaryOriginalLanguage: trimmedText.slice(0, 240),
    });
  }

  // Stage 3-4: Isolated per-attachment STT + Post-transcript triage + Lane A calls (Patch D)
  const readyAttachments = processedAttachments.filter(
    (p) => p.attachmentMeta.status === 'READY' && p.sanitized
  );
  const voiceTranscripts: VoiceTranscript[] = [];
  let combinedLiveRuleLevel: UrgencyLevel = liveTriage.ruleBasedLevel;
  const liveTriageReasons = [...liveTriage.reasons];
  const liveSafetyNotices: SafetyNotice[] = [...liveTriage.safetyNotices];
  let textOnlyLaneA: LaneAOutput | null = null;
  let lastUpstreamAttachmentError: unknown = null;

  if (readyAttachments.length === 0) {
    if (!trimmedText) {
      throw new Error(
        'ALL_ATTACHMENTS_FAILED: All uploaded files failed validation and no text description was provided.'
      );
    }
    textOnlyLaneA = await deps.llmClient.extractLaneA(
      {
        selectedLanguage: input.selectedLanguage,
        jurisdiction: input.jurisdiction,
        userText: trimmedText,
      },
      deps.signal
    );
  } else {
    for (const item of readyAttachments) {
      if (deps.signal?.aborted) {
        throw new Error('AbortError: Case analysis cancelled by user.');
      }

      if (item.attachmentMeta.kind === 'VOICE') {
        try {
          const stt = await deps.llmClient.transcribeAudio(
            {
              selectedLanguage: input.selectedLanguage,
              filename: item.attachmentMeta.filename,
              mime: item.sanitized!.geminiMime,
              base64Data: item.sanitized!.cleanBase64,
              caption: item.caption,
            },
            deps.signal
          );
          // Discard audio binary payload from RAM immediately after STT
          item.sanitized = undefined;

          if (!stt.audioReadable) {
            item.attachmentMeta.status = 'UNREADABLE';
            item.attachmentMeta.error =
              stt.audioReadError || 'Audio could not be transcribed clearly. Please re-record.';
            continue;
          }

          const transcriptRecord: VoiceTranscript = {
            attachmentId: item.attachmentMeta.id,
            filename: item.attachmentMeta.filename,
            detectedLanguage: stt.detectedLanguage,
            originalTranscript: stt.originalTranscript,
            englishSummary: stt.englishSummary,
          };
          item.voiceTranscript = transcriptRecord;
          voiceTranscripts.push(transcriptRecord);

          // Execution Point 3: Server-side deterministic safety triage immediately after STT, before Lane A
          const voiceTriage = evaluateDeterministicTriage(
            stt.originalTranscript.trim()
              ? [{ text: stt.originalTranscript, origin: 'LIVE_USER' }]
              : []
          );
          combinedLiveRuleLevel = maxUrgency(combinedLiveRuleLevel, voiceTriage.ruleBasedLevel);
          liveTriageReasons.push(...voiceTriage.reasons);
          for (const notice of voiceTriage.safetyNotices) {
            if (!liveSafetyNotices.some((n) => n.id === notice.id)) {
              liveSafetyNotices.push(notice);
            }
          }

          if (voiceTriage.liveSelfHarmTriggered) {
            for (const p of processedAttachments) {
              p.sanitized = undefined;
            }
            return buildSelfHarmBypassCase({
              caseId,
              nowIso,
              input,
              attachments: processedAttachments.map((p) => p.attachmentMeta),
              voiceTranscripts,
              ruleBasedLevel: combinedLiveRuleLevel,
              reasons: liveTriageReasons,
              safetyNotices: liveSafetyNotices,
              summaryOriginalLanguage: stt.originalTranscript.slice(0, 240),
            });
          }

          item.laneA = await deps.llmClient.extractLaneA(
            {
              selectedLanguage: input.selectedLanguage,
              jurisdiction: input.jurisdiction,
              userText: trimmedText,
              voiceTranscriptContext: {
                filename: transcriptRecord.filename,
                detectedLanguage: transcriptRecord.detectedLanguage,
                originalTranscript: transcriptRecord.originalTranscript,
                englishSummary: transcriptRecord.englishSummary,
              },
            },
            deps.signal
          );
        } catch (err) {
          item.sanitized = undefined;
          if ((err as Error).name === 'AbortError' || (err as Error).message.includes('AbortError')) {
            throw err;
          }
          if (isPropagatableUpstreamError(err)) {
            lastUpstreamAttachmentError = err;
          }
          item.attachmentMeta.status = 'FAILED';
          item.attachmentMeta.error = sanitizeAttachmentFailureMessage(err);
        }
        continue;
      }

      try {
        const extracted = await deps.llmClient.extractLaneA(
          {
            selectedLanguage: input.selectedLanguage,
            jurisdiction: input.jurisdiction,
            userText: trimmedText,
            attachment: {
              filename: item.attachmentMeta.filename,
              mime: item.sanitized!.geminiMime,
              base64Data: item.sanitized!.cleanBase64,
              caption: item.caption,
            },
          },
          deps.signal
        );
        item.laneA = extracted;
        item.attachmentMeta.pageCount = extracted.attachmentPageCount;
        if (!extracted.attachmentReadable) {
          item.attachmentMeta.status = 'UNREADABLE';
          item.attachmentMeta.error =
            extracted.attachmentReadError ||
            'Document or image was too blurry/illegible. Please re-upload or type key values.';
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError' || (err as Error).message.includes('AbortError')) {
          throw err;
        }
        if (isPropagatableUpstreamError(err)) {
          lastUpstreamAttachmentError = err;
        }
        item.attachmentMeta.status = 'FAILED';
        item.attachmentMeta.error = sanitizeAttachmentFailureMessage(err);
      } finally {
        // Discard base64 payload from RAM immediately after API call
        item.sanitized = undefined;
      }
    }

    // If all attachment extractions failed but user provided text, run text-only fallback
    const anySucceeded = readyAttachments.some((a) => a.laneA);
    if (!anySucceeded && trimmedText) {
      textOnlyLaneA = await deps.llmClient.extractLaneA(
        {
          selectedLanguage: input.selectedLanguage,
          jurisdiction: input.jurisdiction,
          userText: trimmedText,
        },
        deps.signal
      );
    }
  }

  // Stage 2 (Execution Point 4): Re-run deterministic triage on extracted PDF/image text as DOCUMENT
  const docTriageInputs: TriageInputItem[] = [];
  for (const item of processedAttachments) {
    if (
      item.attachmentMeta.kind !== 'VOICE' &&
      item.laneA?.extractedPlainTextForSafetyCheck
    ) {
      docTriageInputs.push({
        text: item.laneA.extractedPlainTextForSafetyCheck,
        origin: 'DOCUMENT',
      });
    }
  }
  const docTriage = evaluateDeterministicTriage(docTriageInputs);

  const combinedRuleLevel = maxUrgency(combinedLiveRuleLevel, docTriage.ruleBasedLevel);
  const allTriageReasons = [...liveTriageReasons, ...docTriage.reasons];
  const allSafetyNotices: SafetyNotice[] = [...liveSafetyNotices, ...docTriage.safetyNotices];

  // Merge Lane A outputs deterministically server-side
  const laneAResults: Array<{
    output: LaneAOutput;
    sourceType: SourceType;
    attachmentId: string | null;
  }> = [];

  if (textOnlyLaneA) {
    laneAResults.push({
      output: textOnlyLaneA,
      sourceType: 'USER_TEXT',
      attachmentId: null,
    });
  }
  for (const item of processedAttachments) {
    if (item.laneA) {
      laneAResults.push({
        output: item.laneA,
        sourceType:
          item.attachmentMeta.kind === 'PDF'
            ? 'PDF'
            : item.attachmentMeta.kind === 'VOICE'
              ? 'VOICE'
              : 'IMAGE',
        attachmentId: item.attachmentMeta.id,
      });
    }
  }

  if (laneAResults.length === 0) {
    if (lastUpstreamAttachmentError) {
      throw lastUpstreamAttachmentError;
    }
    throw new Error(
      'EXTRACTION_FAILED: Unable to extract usable information from the provided inputs.'
    );
  }

  const facts: Fact[] = [];
  const timeline: TimelineEvent[] = [];
  const missingSet = new Set<string>();
  const contradictions: Contradiction[] = [];
  const actions: Action[] = [];
  const clarificationQuestions: ClarificationQuestion[] = [...docTriage.clarificationQuestions];
  const domainSet = new Set<Domain>();
  const secondaryIntentSet = new Set<string>();
  const summaries: string[] = [];
  const origSummaries: string[] = [];
  let modelSuggestedUrgency: UrgencyLevel = 'ROUTINE';
  const modelUrgencyReasons: string[] = [];

  const knownPiiEntities: KnownPiiEntities = {
    persons: [],
    exactLocations: [],
    idNumbers: [],
  };

  for (const res of laneAResults) {
    const o = res.output;
    for (const d of o.domains) domainSet.add(d);
    for (const s of o.intentSecondary) secondaryIntentSet.add(s);
    if (o.summary) summaries.push(o.summary);
    if (o.summaryOriginalLanguage) origSummaries.push(o.summaryOriginalLanguage);
    modelSuggestedUrgency = maxUrgency(modelSuggestedUrgency, o.modelSuggestedUrgency);
    for (const r of o.urgencyReasons) modelUrgencyReasons.push(r);

    for (const f of o.facts) {
      facts.push({
        id: crypto.randomUUID(),
        label: f.label,
        value: f.value,
        unit: f.unit,
        referenceRange: f.referenceRange ?? null,
        sourceType: res.sourceType,
        attachmentId: res.attachmentId,
        sourcePage: f.sourcePage,
        sourceSpan: f.sourceSpan,
        originalDate: f.originalDate,
        detectedLanguage: f.detectedLanguage,
        extractionType: f.extractionType,
        uncertainty: f.uncertainty,
        confirmationRequired: f.confirmationRequired,
        userConfirmed: false, // Server-controlled default
        stale: false,
      });
    }

    for (const t of o.timeline) {
      timeline.push({
        id: crypto.randomUUID(),
        date: t.date,
        label: t.label,
        description: t.description,
        sourceType: res.sourceType,
        attachmentId: res.attachmentId,
        sourcePage: t.sourcePage,
      });
    }

    for (const m of o.missingInformation) missingSet.add(m);

    for (const c of o.contradictions) {
      contradictions.push({
        id: crypto.randomUUID(),
        description: c.description,
        sideA: { factId: `unlinked-a-${crypto.randomUUID().slice(0, 8)}`, value: c.sideAValue },
        sideB: { factId: `unlinked-b-${crypto.randomUUID().slice(0, 8)}`, value: c.sideBValue },
        whyItMatters: c.whyItMatters,
        resolution: null,
      });
    }

    for (const q of o.clarificationQuestions) {
      if (clarificationQuestions.length < 3) {
        clarificationQuestions.push({
          id: crypto.randomUUID(),
          question: q.question,
          reason: q.reason,
          source: 'MODEL',
          linkedTerm: null,
          answer: null,
        });
      }
    }

    for (const a of o.proposedActions) {
      if (LANE_A_LOCAL_TOOLS.has(a.toolId)) {
        actions.push({
          id: crypto.randomUUID(),
          title: a.title,
          description: a.description,
          reason: a.reason,
          bucket: a.bucket,
          toolId: a.toolId,
          toolInput: a.draftText ? { draftText: a.draftText } : {},
          factIds: [],
          evidenceIds: [],
          approvalRequired: false,
          stale: false,
          status: 'PROPOSED', // Server-only initial status
        });
      }
    }

    knownPiiEntities.persons!.push(...o.detectedPiiEntities.persons);
    knownPiiEntities.exactLocations!.push(...o.detectedPiiEntities.exactLocations);
    knownPiiEntities.idNumbers!.push(...o.detectedPiiEntities.idNumbers);
  }

  // Ensure baseline local share/export actions are available if model proposed none
  if (actions.length === 0) {
    actions.push({
      id: crypto.randomUUID(),
      title: 'Copy organized summary',
      description: 'Copy a redacted summary of your case to review or share safely.',
      reason: 'Keeps your details under your control without submitting anything automatically.',
      bucket: 'DO_NEXT',
      toolId: 'copy_text',
      toolInput: {},
      factIds: [],
      evidenceIds: [],
      approvalRequired: false,
      stale: false,
      status: 'PROPOSED',
    });
  }

  const verificationProposals = buildVerificationProposals({
    laneAResults: laneAResults.map((r) => r.output),
    facts,
    jurisdiction: laneAResults[0].output.jurisdiction ?? input.jurisdiction,
    knownEntities: knownPiiEntities,
  });

  const floorResult = applyUrgencyFloor(combinedRuleLevel, modelSuggestedUrgency);
  const rawCase = CaseSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    caseId,
    createdAt: nowIso,
    updatedAt: nowIso,
    selectedLanguage: input.selectedLanguage,
    jurisdiction: laneAResults[0].output.jurisdiction ?? input.jurisdiction,
    groundingState: deps.config.groundingAvailable ? 'SKIPPED' : 'UNAVAILABLE_NO_BILLING',
    attachments: processedAttachments.map((p) => p.attachmentMeta),
    voiceTranscripts,
    intent: {
      primary: laneAResults[0].output.intentPrimary,
      secondary: Array.from(secondaryIntentSet),
    },
    domains: domainSet.size > 0 ? Array.from(domainSet) : ['CIVIC'],
    summary: summaries.join('\n\n'),
    summaryOriginalLanguage: origSummaries.join('\n\n') || trimmedText.slice(0, 300),
    urgency: {
      level: floorResult.level,
      ruleBasedLevel: combinedRuleLevel,
      modelSuggestedLevel: modelSuggestedUrgency,
      floorApplied: floorResult.floorApplied,
      reasons: [...allTriageReasons, ...modelUrgencyReasons],
    },
    facts,
    timeline,
    missingInformation: Array.from(missingSet),
    contradictions,
    evidence: [],
    verificationProposals,
    actions,
    clarificationQuestions,
    safetyNotices: allSafetyNotices,
    lastChangeSummary: null,
  });

  const guardContext = [
    trimmedText,
    ...voiceTranscripts.map((v) => `${v.originalTranscript} ${v.englishSummary}`),
    ...laneAResults.map((r) => r.output.extractedPlainTextForSafetyCheck ?? ''),
  ];
  const caseRecord = CaseSchema.parse(applyPhase4DomainGuardrails(rawCase, guardContext));

  return { caseRecord, knownPiiEntities };
}
