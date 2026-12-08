import * as z from 'zod';

export const SCHEMA_VERSION = '3.0.0' as const;

export const LanguageCodeSchema = z.enum(['en-IN', 'hi-IN', 'bn-IN']);
export type LanguageCode = z.infer<typeof LanguageCodeSchema>;

export const GroundingStateSchema = z.enum([
  'AVAILABLE',
  'UNAVAILABLE_NO_BILLING',
  'FAILED',
  'SKIPPED',
]);
export type GroundingState = z.infer<typeof GroundingStateSchema>;

export const AttachmentKindSchema = z.enum(['IMAGE', 'PDF', 'VOICE']);
export type AttachmentKind = z.infer<typeof AttachmentKindSchema>;

export const AttachmentStatusSchema = z.enum([
  'READY',
  'PARTIAL',
  'UNREADABLE',
  'FAILED',
]);
export type AttachmentStatus = z.infer<typeof AttachmentStatusSchema>;

export const AttachmentSchema = z.object({
  id: z.string().min(1),
  kind: AttachmentKindSchema,
  filename: z.string().min(1),
  mime: z.string().min(1),
  size: z.number().int().nonnegative(),
  status: AttachmentStatusSchema,
  pageCount: z.number().int().positive().nullable(),
  error: z.string().nullable(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const DomainSchema = z.enum(['CIVIC', 'HEALTH', 'EMERGENCY', 'OTHER']);
export type Domain = z.infer<typeof DomainSchema>;

export const UrgencyLevelSchema = z.enum([
  'ROUTINE',
  'IMPORTANT',
  'HIGH_PRIORITY',
  'POTENTIAL_IMMEDIATE_DANGER',
]);
export type UrgencyLevel = z.infer<typeof UrgencyLevelSchema>;

export const SourceTypeSchema = z.enum([
  'USER_TEXT',
  'VOICE',
  'IMAGE',
  'PDF',
  'EXTERNAL',
]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const ExtractionTypeSchema = z.enum(['EXPLICIT', 'INFERRED']);
export type ExtractionType = z.infer<typeof ExtractionTypeSchema>;

export const UncertaintyLabelSchema = z.enum([
  'EXPLICIT_USER',
  'EXTRACTED_FROM_SOURCE',
  'EXTERNALLY_SUPPORTED',
  'INFERRED',
  'UNCLEAR',
  'UNKNOWN',
  'CONTRADICTORY',
]);
export type UncertaintyLabel = z.infer<typeof UncertaintyLabelSchema>;

export const EmergencyScenarioIdSchema = z.enum([
  'flood',
  'fire',
  'earthquake',
  'cyclone',
  'road_accident',
  'medical_emergency',
]);
export type EmergencyScenarioId = z.infer<typeof EmergencyScenarioIdSchema>;

export const EmergencyGuidanceItemSchema = z.object({
  scenarioId: EmergencyScenarioIdSchema,
  language: LanguageCodeSchema,
  reviewStatus: z.enum(['REVIEWED_BASELINE', 'AGENT_DRAFT']),
  title: z.string().min(1),
  immediateSteps: z.array(z.string().min(1)),
  avoidSteps: z.array(z.string().min(1)),
  recommendedHelplineNumbers: z.array(z.string().min(1)),
});
export type EmergencyGuidanceItem = z.infer<typeof EmergencyGuidanceItemSchema>;

export const HealthcareSummarySchema = z.object({
  documentedFacts: z.array(z.string()),
  possibleInterpretations: z.array(z.string()),
  needsProfessionalReview: z.array(z.string()),
  clinicianQuestions: z.array(z.string()),
  duplicateReportWarnings: z.array(z.string()),
});
export type HealthcareSummary = z.infer<typeof HealthcareSummarySchema>;

export const FactSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  value: z.string().min(1),
  unit: z.string().nullable(),
  referenceRange: z.string().nullable().optional(),
  sourceType: SourceTypeSchema,
  attachmentId: z.string().nullable(),
  sourcePage: z.number().int().positive().nullable(),
  sourceSpan: z.string().nullable(),
  originalDate: z.string().nullable(),
  detectedLanguage: z.string().min(2),
  extractionType: ExtractionTypeSchema,
  uncertainty: UncertaintyLabelSchema,
  confirmationRequired: z.boolean(),
  userConfirmed: z.boolean(),
  stale: z.boolean(),
});
export type Fact = z.infer<typeof FactSchema>;

export const TimelineEventSchema = z.object({
  id: z.string().min(1),
  date: z.string().nullable(),
  label: z.string().min(1),
  description: z.string().min(1),
  sourceType: SourceTypeSchema,
  attachmentId: z.string().nullable(),
  sourcePage: z.number().int().positive().nullable(),
});
export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

export const ContradictionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  sideA: z.object({
    factId: z.string().min(1),
    value: z.string().min(1),
  }),
  sideB: z.object({
    factId: z.string().min(1),
    value: z.string().min(1),
  }),
  whyItMatters: z.string().min(1),
  resolution: z.string().nullable(),
});
export type Contradiction = z.infer<typeof ContradictionSchema>;

export const EvidenceStatusSchema = z.enum([
  'VERIFIED_BY_OFFICIAL_SOURCE',
  'CORROBORATED_BY_INDEPENDENT_SOURCES',
  'PARTIALLY_VERIFIED',
  'CONFLICTING_INFORMATION',
  'OUTDATED_INFORMATION',
  'UNVERIFIED',
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const ClaimTypeSchema = z.enum([
  'STATUTORY_DEADLINE',
  'FILING_PROCEDURE',
  'OFFICIAL_PORTAL',
  'PENALTY_CONSEQUENCE',
  'PUBLIC_ADVISORY',
  'DOCUMENT_REQUIREMENT',
]);
export type ClaimType = z.infer<typeof ClaimTypeSchema>;

export const VerificationProposalSchema = z.object({
  id: z.string().min(1),
  claim: z.string().min(1),
  claimType: ClaimTypeSchema,
  factIds: z.array(z.string()),
  query: z.string().min(1).max(120),
  parameters: z.object({
    actOrScheme: z.string().nullable(),
    formCode: z.string().nullable(),
    state: z.string().nullable(),
    year: z.string().nullable(),
  }),
  status: z.enum([
    'PENDING_APPROVAL',
    'APPROVED',
    'EXECUTED',
    'DECLINED',
    'BLOCKED_UNAVAILABLE',
  ]),
});
export type VerificationProposal = z.infer<typeof VerificationProposalSchema>;

export const EvidenceSchema = z.object({
  id: z.string().min(1),
  claim: z.string().min(1),
  factIds: z.array(z.string()),
  sourceTitle: z.string().min(1),
  resolvedPublisher: z.string().nullable(),
  url: z.string().url().nullable(),
  canonicalUrl: z.string().url().nullable(),
  publishedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  retrievedAt: z.string().min(1),
  supportingExcerpt: z.string().nullable(),
  status: EvidenceStatusSchema,
  isOfficialDomain: z.boolean(),
  limitations: z.string().min(1),
  queryUsed: z.string().min(1),
  stale: z.boolean().default(false),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const ActionBucketSchema = z.enum([
  'DO_NOW',
  'DO_NEXT',
  'PREPARE',
  'FOLLOW_UP',
]);
export type ActionBucket = z.infer<typeof ActionBucketSchema>;

export const ToolIdSchema = z.enum([
  'copy_text',
  'download_summary',
  'print_summary',
  'open_official_site',
  'open_phone_link',
  'prepare_draft',
]);
export type ToolId = z.infer<typeof ToolIdSchema>;

export const ActionStatusSchema = z.enum([
  'PROPOSED',
  'APPROVED',
  'DONE_LOCAL',
  'DECLINED',
  'BLOCKED',
]);
export type ActionStatus = z.infer<typeof ActionStatusSchema>;

export const ActionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  reason: z.string().min(1),
  bucket: ActionBucketSchema,
  toolId: ToolIdSchema,
  toolInput: z.record(z.string(), z.unknown()),
  factIds: z.array(z.string()),
  evidenceIds: z.array(z.string()),
  approvalRequired: z.boolean(),
  stale: z.boolean(),
  status: ActionStatusSchema,
});
export type Action = z.infer<typeof ActionSchema>;

export const ClarificationQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  reason: z.string().min(1),
  source: z.enum(['RULE', 'MODEL']),
  linkedTerm: z.string().nullable().optional(),
  answer: z.string().nullable().optional(),
});
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;

export const SafetyNoticeSchema = z.object({
  id: z.string().min(1),
  severity: UrgencyLevelSchema,
  title: z.string().min(1),
  message: z.string().min(1),
  source: z.enum(['RULE', 'MODEL']),
  isSelfHarm: z.boolean().default(false),
});
export type SafetyNotice = z.infer<typeof SafetyNoticeSchema>;

export const VoiceTranscriptSchema = z.object({
  attachmentId: z.string().min(1),
  filename: z.string().min(1),
  detectedLanguage: z.string().min(2),
  originalTranscript: z.string(),
  englishSummary: z.string(),
});
export type VoiceTranscript = z.infer<typeof VoiceTranscriptSchema>;

export const CaseSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  caseId: z.string().uuid(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  selectedLanguage: LanguageCodeSchema,
  jurisdiction: z.string().nullable(),
  groundingState: GroundingStateSchema,
  attachments: z.array(AttachmentSchema),
  voiceTranscripts: z.array(VoiceTranscriptSchema).default([]),
  intent: z.object({
    primary: z.string().min(1),
    secondary: z.array(z.string()),
  }),
  domains: z.array(DomainSchema).min(1),
  summary: z.string().min(1),
  summaryOriginalLanguage: z.string().min(1),
  urgency: z.object({
    level: UrgencyLevelSchema,
    ruleBasedLevel: UrgencyLevelSchema,
    modelSuggestedLevel: UrgencyLevelSchema,
    floorApplied: z.boolean(),
    reasons: z.array(z.string()),
  }),
  facts: z.array(FactSchema),
  timeline: z.array(TimelineEventSchema),
  missingInformation: z.array(z.string()),
  contradictions: z.array(ContradictionSchema),
  evidence: z.array(EvidenceSchema),
  verificationProposals: z.array(VerificationProposalSchema).optional(),
  actions: z.array(ActionSchema),
  clarificationQuestions: z.array(ClarificationQuestionSchema),
  safetyNotices: z.array(SafetyNoticeSchema),
  healthcareSummary: HealthcareSummarySchema.optional(),
  emergencyGuidance: z.array(EmergencyGuidanceItemSchema).optional(),
  confirmedLocation: z.string().nullable().optional(),
  lastChangeSummary: z.string().nullable(),
});
export type CaseRecord = z.infer<typeof CaseSchema>;

/**
 * Schema expected strictly from Lane A (Untrusted Content Lane).
 * Zero tool authorization flags, zero external URLs, zero verification verdicts.
 */
export const LaneAFactSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  unit: z.string().nullable(),
  referenceRange: z.string().nullable().optional(),
  sourcePage: z.number().int().positive().nullable(),
  sourceSpan: z.string().nullable(),
  originalDate: z.string().nullable(),
  detectedLanguage: z.string().min(2),
  extractionType: ExtractionTypeSchema,
  uncertainty: UncertaintyLabelSchema,
  confirmationRequired: z.boolean(),
});

export const LaneATimelineItemSchema = z.object({
  date: z.string().nullable(),
  label: z.string().min(1),
  description: z.string().min(1),
  sourcePage: z.number().int().positive().nullable(),
});

export const LaneAContradictionSchema = z.object({
  description: z.string().min(1),
  sideAValue: z.string().min(1),
  sideBValue: z.string().min(1),
  whyItMatters: z.string().min(1),
});

export const LaneAActionProposalSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  reason: z.string().min(1),
  bucket: ActionBucketSchema,
  toolId: z.enum(['copy_text', 'download_summary', 'print_summary', 'prepare_draft']),
  draftText: z.string().nullable(),
});

export const LaneAOutputSchema = z.object({
  intentPrimary: z.string().min(1),
  intentSecondary: z.array(z.string()),
  domains: z.array(DomainSchema).min(1),
  jurisdiction: z.string().nullable(),
  summary: z.string().min(1),
  summaryOriginalLanguage: z.string().min(1),
  modelSuggestedUrgency: UrgencyLevelSchema,
  urgencyReasons: z.array(z.string()),
  extractedPlainTextForSafetyCheck: z.string().nullable(),
  attachmentReadable: z.boolean(),
  attachmentPageCount: z.number().int().positive().nullable(),
  attachmentReadError: z.string().nullable(),
  facts: z.array(LaneAFactSchema),
  timeline: z.array(LaneATimelineItemSchema),
  missingInformation: z.array(z.string()),
  contradictions: z.array(LaneAContradictionSchema),
  clarificationQuestions: z.array(
    z.object({
      question: z.string().min(1),
      reason: z.string().min(1),
    })
  ),
  proposedActions: z.array(LaneAActionProposalSchema),
  detectedPiiEntities: z.object({
    persons: z.array(z.string()),
    exactLocations: z.array(z.string()),
    idNumbers: z.array(z.string()),
  }),
  claimCandidates: z
    .array(
      z.object({
        claim: z.string().min(1),
        claimType: ClaimTypeSchema,
        actOrScheme: z.string().nullable(),
        formCode: z.string().nullable(),
        state: z.string().nullable(),
        year: z.string().nullable(),
      })
    )
    .default([]),
});
export type LaneAOutput = z.infer<typeof LaneAOutputSchema>;

/**
 * Strips common markdown JSON fences and validates Lane A output via Zod.
 * Repairs only missing optional container defaults cleanly without inventing facts.
 */
export function repairAndParseLaneA(rawText: string): LaneAOutput {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(unfenced);
  } catch {
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsedJson = JSON.parse(unfenced.slice(firstBrace, lastBrace + 1));
    } else {
      throw new Error('LANE_A_INVALID_JSON: Response did not contain a valid JSON object.');
    }
  }

  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
    const obj = parsedJson as Record<string, unknown>;
    if (!Array.isArray(obj.intentSecondary)) obj.intentSecondary = [];
    if (!Array.isArray(obj.domains) || obj.domains.length === 0) obj.domains = ['CIVIC'];
    if (!Array.isArray(obj.urgencyReasons)) obj.urgencyReasons = [];
    if (!Array.isArray(obj.facts)) obj.facts = [];
    if (!Array.isArray(obj.timeline)) obj.timeline = [];
    if (!Array.isArray(obj.missingInformation)) obj.missingInformation = [];
    if (!Array.isArray(obj.contradictions)) obj.contradictions = [];
    if (!Array.isArray(obj.clarificationQuestions)) obj.clarificationQuestions = [];
    if (!Array.isArray(obj.proposedActions)) obj.proposedActions = [];
    if (typeof obj.attachmentReadable !== 'boolean') obj.attachmentReadable = true;
    if (obj.attachmentPageCount === undefined) obj.attachmentPageCount = null;
    if (obj.attachmentReadError === undefined) obj.attachmentReadError = null;
    if (obj.extractedPlainTextForSafetyCheck === undefined) obj.extractedPlainTextForSafetyCheck = null;
    if (obj.jurisdiction === undefined) obj.jurisdiction = null;
    if (!obj.detectedPiiEntities || typeof obj.detectedPiiEntities !== 'object') {
      obj.detectedPiiEntities = { persons: [], exactLocations: [], idNumbers: [] };
    }
    if (!Array.isArray(obj.claimCandidates)) {
      obj.claimCandidates = [];
    }
  }

  return LaneAOutputSchema.parse(parsedJson);
}

export const HelplineEntrySchema = z.object({
  id: z.string().min(1),
  number: z.string().min(1),
  label: z.string().min(1),
  category: z.enum(['EMERGENCY', 'MENTAL_HEALTH', 'DISASTER', 'CHILD', 'WOMEN', 'CYBER']),
  stateDependent: z.boolean(),
  note: z.string().nullable(),
  status: z.enum(['VERIFIED', 'UNVERIFIED_CANDIDATE']),
  sourceUrl: z.string().url().nullable(),
  verifiedOn: z.string().nullable(),
});
export type HelplineEntry = z.infer<typeof HelplineEntrySchema>;

export const AudioSttOutputSchema = z.object({
  audioReadable: z.boolean(),
  audioReadError: z.string().nullable(),
  detectedLanguage: z.string().min(2),
  originalTranscript: z.string(),
  englishSummary: z.string(),
});
export type AudioSttOutput = z.infer<typeof AudioSttOutputSchema>;

export const IncrementalRecomputeOutputSchema = z.object({
  summary: z.string().min(1),
  timeline: z.array(LaneATimelineItemSchema),
  contradictions: z.array(LaneAContradictionSchema),
  proposedActions: z.array(LaneAActionProposalSchema),
  changeSummary: z.string().min(1),
});
export type IncrementalRecomputeOutput = z.infer<typeof IncrementalRecomputeOutputSchema>;

export const CapabilitiesSchema = z.object({
  phase: z.number().int().min(1),
  llmMode: z.enum(['LIVE', 'MOCK', 'UNCONFIGURED']),
  modelFast: z.string().min(1),
  modelStrong: z.string().min(1),
  groundingAvailable: z.boolean(),
  featureFlags: z.object({
    voiceEnabled: z.boolean(),
    factEditingEnabled: z.boolean(),
    readAloudEnabled: z.boolean(),
    verificationUiEnabled: z.boolean(),
    healthcareModuleEnabled: z.boolean(),
    emergencyModuleEnabled: z.boolean(),
    videoEnabled: z.boolean(),
  }),
  limits: z.object({
    maxAttachments: z.number().int().positive(),
    maxImageBytes: z.number().int().positive(),
    maxPdfBytes: z.number().int().positive(),
    maxAudioBytes: z.number().int().positive(),
    maxAudioDurationSec: z.number().int().positive(),
    maxBase64RequestBytes: z.number().int().positive(),
  }),
  verifiedHelplines: z.array(HelplineEntrySchema),
  pilotScope: z
    .object({
      enabled: z.boolean(),
      inviteRequired: z.boolean(),
      allowedLanguages: z.array(LanguageCodeSchema),
      allowedDomains: z.array(DomainSchema),
      excludedDomains: z.array(DomainSchema),
    })
    .optional(),
});
export type Capabilities = z.infer<typeof CapabilitiesSchema>;

export function exportCaseJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(CaseSchema) as Record<string, unknown>;
}
