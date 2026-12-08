import crypto from 'node:crypto';
import * as z from 'zod';
import {
  CaseSchema,
  type Action,
  type CaseRecord,
  type Contradiction,
  type TimelineEvent,
} from '../../shared/schemas.js';
import {
  applyUrgencyFloor,
  evaluateDeterministicTriage,
  maxUrgency,
} from '../../shared/triage.js';
import type { LlmClient } from './llmClient.js';
import { LANE_A_LOCAL_TOOLS } from './toolRegistry.js';
import { applyPhase4DomainGuardrails, sanitizeEmergencyClaims } from './domainGuardrails.js';

export const FactEditPatchSchema = z.object({
  value: z.string().min(1).max(2000).optional(),
  unit: z.string().max(100).nullable().optional(),
  userConfirmed: z.boolean().optional(),
});

export const ContradictionResolveSchema = z.object({
  resolution: z.string().min(1).max(2000),
});

export const ClarificationAnswerSchema = z.object({
  answer: z.string().min(1).max(2000),
});

const AFFIRMATIVE_ASCII_RE =
  /^(?:yes|y|yeah|yep|true|happening(?:\s+now)?|active|haan|ha|ji\s*haan)\b/i;

const AFFIRMATIVE_INDIC_RE =
  /^(?:हाँ|हां|जी\s*हाँ|जी\s*हां|अभी\s*हो\s*रहा|হ্যাঁ|হাঁ|এখনই\s*হচ্ছে)(?:\s|[.,!?;।]|$)/u;

function isAffirmativeConfirmation(answer: string): boolean {
  const trimmed = answer.normalize('NFKC').trim();
  return (
    AFFIRMATIVE_ASCII_RE.test(trimmed) ||
    AFFIRMATIVE_INDIC_RE.test(trimmed) ||
    /\bhappening\s+right\s+now\b/i.test(trimmed) ||
    /\byes\b/i.test(trimmed)
  );
}

async function runDownstreamRefresh(
  updatedCase: CaseRecord,
  changeDescription: string,
  llmClient: LlmClient,
  signal?: AbortSignal
): Promise<CaseRecord> {
  const nowIso = new Date().toISOString();

  // Stage dependency DAG: facts -> timeline/contradictions -> claims -> evidence -> actions
  // Mark existing external evidence stale and require re-approval for re-verification
  const staleEvidence = updatedCase.evidence.map((e) => ({ ...e, stale: true }));
  const refreshedProposals = (updatedCase.verificationProposals ?? []).map((p) =>
    p.status === 'EXECUTED' || p.status === 'BLOCKED_UNAVAILABLE'
      ? { ...p, status: 'PENDING_APPROVAL' as const }
      : p
  );

  try {
    const recomputed = await llmClient.recomputeDownstream(
      { caseRecord: updatedCase, changeDescription },
      signal
    );

    const newTimeline: TimelineEvent[] = recomputed.timeline.map((t) => ({
      id: crypto.randomUUID(),
      date: t.date,
      label: t.label,
      description: t.description,
      sourceType: 'USER_TEXT',
      attachmentId: null,
      sourcePage: t.sourcePage,
    }));

    // Keep user-resolved contradictions intact, merge newly surfaced unresolved ones
    const resolvedContradictions = updatedCase.contradictions.filter((c) => c.resolution !== null);
    const refreshedUnresolved: Contradiction[] = recomputed.contradictions.map((c) => ({
      id: crypto.randomUUID(),
      description: c.description,
      sideA: { factId: `recomputed-a-${crypto.randomUUID().slice(0, 8)}`, value: c.sideAValue },
      sideB: { factId: `recomputed-b-${crypto.randomUUID().slice(0, 8)}`, value: c.sideBValue },
      whyItMatters: c.whyItMatters,
      resolution: null,
    }));

    // Preserve user-completed local drafts marked stale, and add refreshed proposed actions
    const preservedDoneLocal: Action[] = updatedCase.actions
      .filter((a) => a.status === 'DONE_LOCAL')
      .map((a) => ({ ...a, stale: true }));

    const refreshedActions: Action[] = recomputed.proposedActions
      .filter((a) => LANE_A_LOCAL_TOOLS.has(a.toolId))
      .map((a) => ({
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
        status: 'PROPOSED',
      }));

    return CaseSchema.parse(
      applyPhase4DomainGuardrails(
        {
          ...updatedCase,
          updatedAt: nowIso,
          summary: recomputed.summary,
          timeline: newTimeline.length > 0 ? newTimeline : updatedCase.timeline,
          contradictions: [...resolvedContradictions, ...refreshedUnresolved],
          evidence: staleEvidence,
          verificationProposals: refreshedProposals,
          actions: [...refreshedActions, ...preservedDoneLocal],
          lastChangeSummary: recomputed.changeSummary,
        },
        [updatedCase.summary]
      )
    );
  } catch (err) {
    if (
      signal?.aborted ||
      (err && typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError')
    ) {
      throw err;
    }
    // Deterministic fallback when LLM incremental refresh fails or is rate-limited:
    // Mark downstream actions/evidence stale cleanly without losing the user's edit.
    return CaseSchema.parse(
      applyPhase4DomainGuardrails(
        {
          ...updatedCase,
          updatedAt: nowIso,
          evidence: staleEvidence,
          verificationProposals: refreshedProposals,
          actions: updatedCase.actions.map((a) => ({ ...a, stale: true })),
          lastChangeSummary: `What changed: ${changeDescription}. Downstream actions are marked stale for review.`,
        },
        [updatedCase.summary]
      )
    );
  }
}

export async function editFactAndRecompute(
  caseRecord: CaseRecord,
  factId: string,
  rawPatch: unknown,
  llmClient: LlmClient,
  signal?: AbortSignal
): Promise<CaseRecord> {
  const patch = FactEditPatchSchema.parse(rawPatch);
  const idx = caseRecord.facts.findIndex((f) => f.id === factId);
  if (idx === -1) {
    throw new Error('FACT_NOT_FOUND');
  }

  const target = caseRecord.facts[idx];
  const nextValue = patch.value ?? target.value;
  const nextUnit = patch.unit !== undefined ? patch.unit : target.unit;
  const nextConfirmed = patch.userConfirmed ?? true;

  const updatedFacts = caseRecord.facts.map((f, i) =>
    i === idx
      ? {
          ...f,
          value: nextValue,
          unit: nextUnit,
          userConfirmed: nextConfirmed,
          confirmationRequired: !nextConfirmed,
          stale: false,
          uncertainty: patch.value && patch.value !== target.value ? ('EXPLICIT_USER' as const) : f.uncertainty,
        }
      : f
  );

  // Re-run deterministic triage on edited fact value as LIVE_USER
  const triage = evaluateDeterministicTriage([{ text: `${target.label}: ${nextValue}`, origin: 'LIVE_USER' }]);
  const nextRuleLevel = maxUrgency(caseRecord.urgency.ruleBasedLevel, triage.ruleBasedLevel);
  const floor = applyUrgencyFloor(nextRuleLevel, caseRecord.urgency.modelSuggestedLevel);

  const changeDescription =
    patch.value && patch.value !== target.value
      ? `Updated "${target.label}" from "${target.value}" to "${nextValue}"`
      : `Confirmed "${target.label}" = "${nextValue}"`;

  const updatedBase: CaseRecord = {
    ...caseRecord,
    facts: updatedFacts,
    urgency: {
      level: floor.level,
      ruleBasedLevel: nextRuleLevel,
      modelSuggestedLevel: caseRecord.urgency.modelSuggestedLevel,
      floorApplied: floor.floorApplied || caseRecord.urgency.floorApplied,
      reasons: [...caseRecord.urgency.reasons, ...triage.reasons],
    },
    safetyNotices: [
      ...caseRecord.safetyNotices,
      ...triage.safetyNotices.filter(
        (n) => !caseRecord.safetyNotices.some((existing) => existing.id === n.id)
      ),
    ],
  };

  return runDownstreamRefresh(updatedBase, changeDescription, llmClient, signal);
}

export async function resolveContradictionAndRecompute(
  caseRecord: CaseRecord,
  contradictionId: string,
  rawBody: unknown,
  llmClient: LlmClient,
  signal?: AbortSignal
): Promise<CaseRecord> {
  const { resolution } = ContradictionResolveSchema.parse(rawBody);
  const target = caseRecord.contradictions.find((c) => c.id === contradictionId);
  if (!target) {
    throw new Error('CONTRADICTION_NOT_FOUND');
  }

  const updatedContradictions = caseRecord.contradictions.map((c) =>
    c.id === contradictionId ? { ...c, resolution } : c
  );

  const updatedBase: CaseRecord = {
    ...caseRecord,
    contradictions: updatedContradictions,
  };

  return runDownstreamRefresh(
    updatedBase,
    `Resolved conflict "${target.description}" as "${resolution}"`,
    llmClient,
    signal
  );
}

export async function answerClarificationAndRecompute(
  caseRecord: CaseRecord,
  questionId: string,
  rawBody: unknown,
  llmClient: LlmClient,
  signal?: AbortSignal
): Promise<CaseRecord> {
  const { answer } = ClarificationAnswerSchema.parse(rawBody);
  const target = caseRecord.clarificationQuestions.find((q) => q.id === questionId);
  if (!target) {
    throw new Error('CLARIFICATION_NOT_FOUND');
  }

  const updatedQuestions = caseRecord.clarificationQuestions.map((q) =>
    q.id === questionId ? { ...q, answer } : q
  );

  const triage = evaluateDeterministicTriage([{ text: answer, origin: 'LIVE_USER' }]);
  let nextRuleLevel = maxUrgency(caseRecord.urgency.ruleBasedLevel, triage.ruleBasedLevel);
  const extraReasons = [...triage.reasons];
  const extraNotices = [...triage.safetyNotices];

  // Patch F: If user confirms a document-detected emergency term is happening right now, escalate to full danger flow
  if (target.source === 'RULE' && target.id === 'rule-doc-confirm-1' && isAffirmativeConfirmation(answer)) {
    nextRuleLevel = 'POTENTIAL_IMMEDIATE_DANGER';
    extraReasons.push(
      `User confirmed document safety term (${target.linkedTerm || 'urgent concern'}) is active right now (Patch F escalation).`
    );
    extraNotices.push({
      id: 'rule-doc-escalated-danger',
      severity: 'POTENTIAL_IMMEDIATE_DANGER',
      title: 'Immediate Safety Escalation Confirmed',
      message:
        'You confirmed this urgent situation is happening right now. Please contact emergency services (112 in India, or Tele-MANAS 14416 for crisis support) immediately.',
      source: 'RULE',
      isSelfHarm: false,
    });
  }

  const floor = applyUrgencyFloor(nextRuleLevel, caseRecord.urgency.modelSuggestedLevel);

  const updatedBase: CaseRecord = {
    ...caseRecord,
    clarificationQuestions: updatedQuestions,
    urgency: {
      level: floor.level,
      ruleBasedLevel: nextRuleLevel,
      modelSuggestedLevel: caseRecord.urgency.modelSuggestedLevel,
      floorApplied: floor.floorApplied || caseRecord.urgency.floorApplied,
      reasons: [...caseRecord.urgency.reasons, ...extraReasons],
    },
    safetyNotices: [
      ...caseRecord.safetyNotices,
      ...extraNotices.filter(
        (n) => !caseRecord.safetyNotices.some((existing) => existing.id === n.id)
      ),
    ],
  };

  return runDownstreamRefresh(
    updatedBase,
    `Answered clarification "${target.question}"`,
    llmClient,
    signal
  );
}

export const LocationConfirmPatchSchema = z.object({
  location: z.string().min(2).max(300),
});

export async function confirmEmergencyLocation(
  caseRecord: CaseRecord,
  rawBody: unknown
): Promise<CaseRecord> {
  const { location } = LocationConfirmPatchSchema.parse(rawBody);
  const cleanLoc = sanitizeEmergencyClaims(location.trim());
  const triage = evaluateDeterministicTriage([{ text: cleanLoc, origin: 'LIVE_USER' }]);
  const nextRuleLevel = maxUrgency(caseRecord.urgency.ruleBasedLevel, triage.ruleBasedLevel);
  const floor = applyUrgencyFloor(nextRuleLevel, caseRecord.urgency.modelSuggestedLevel);

  return CaseSchema.parse({
    ...caseRecord,
    updatedAt: new Date().toISOString(),
    confirmedLocation: cleanLoc,
    urgency: {
      level: floor.level,
      ruleBasedLevel: nextRuleLevel,
      modelSuggestedLevel: caseRecord.urgency.modelSuggestedLevel,
      floorApplied: floor.floorApplied || caseRecord.urgency.floorApplied,
      reasons: [...caseRecord.urgency.reasons, ...triage.reasons],
    },
    lastChangeSummary: `User confirmed emergency location: ${cleanLoc}`,
  });
}
