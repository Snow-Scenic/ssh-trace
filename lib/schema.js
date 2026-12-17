import { z } from 'zod'

/** Hard retained-row capacity for one visible tool call. All recognized rows are counted; risky rows are retained first. */
export const MAX_OPERATIONS_PER_TRACE = 256

export const DOMAIN_NAME = 'ssh_trace'
export const DOMAIN_VERSION = 1
export const RECORD_SCHEMA_VERSION = 1

const ns = z.string().nullable()
const nb = z.boolean()
const nn = z.number().nullable()
const Effect = z.enum(['delete', 'system', 'modify', 'create', 'device', 'query', 'run'])
export const AiAnalysisSchema = z.object({
  status: z.enum(['queued', 'analyzing', 'done', 'failed', 'skipped']),
  risk: z.enum(['low', 'medium', 'high', 'unknown']).nullable(),
  purpose: z.string().max(800).nullable(),
  rationale: z.string().max(800).nullable(),
  knownEffect: z.string().max(1000).nullable(),
  provider: z.string().max(120).nullable(),
  model: z.string().max(160).nullable(),
  promptVersion: z.string().max(80),
  basedOnRevision: z.number().int().nonnegative(),
  recordRevision: z.number().int().nonnegative().nullable().optional(),
  generatedAt: z.string().nullable(),
  reason: z.string().max(400).nullable(),
  simulated: z.boolean(),
  usage: z.object({ inputTokens: z.number().nonnegative().nullable(), outputTokens: z.number().nonnegative().nullable(), calls: z.number().int().nonnegative(), kind: z.enum(['provider', 'simulated']).optional() }).nullable(),
}).nullable().optional()

/** Internal, plain-JSON trace record. Never contains raw stdout/stderr or credentials. */
export const TraceRecordSchema = z.object({
  schemaVersion: z.literal(RECORD_SCHEMA_VERSION),
  traceId: z.string().min(8).max(80),
  revision: z.number().int().nonnegative(),
  ordinal: z.number().int().nonnegative().default(0),
  createdOrdinal: z.number().int().nonnegative().default(0),
  focusOrdinal: z.number().int().nonnegative().default(0),
  toolName: z.string().min(1).max(160),
  origin: z.enum(['plugin-direct', 'native-host', 'observed-external', 'ptc-observed']),
  external: nb,
  isPtc: nb,
  confidence: z.enum(['direct', 'native-host', 'likely', 'heuristic', 'unverified']),

  sourceSessionId: ns,
  /** Canonical local workspace cwd captured from the trusted live session header; never the remote SSH cwd. */
  workspaceId: z.string().max(1200).nullable().optional().default(null),
  rootSessionId: ns,
  parentSessionId: ns,
  agentId: ns,
  agentLabel: ns,
  callId: z.string().min(1).max(300),
  rootCallId: ns,
  parentCallId: ns,
  subCallId: ns,
  startSeq: nn,
  inherited: nb,
  relationPending: nb,

  requestedAt: ns,
  observedAt: z.string(),
  startedAt: ns,
  acceptedAt: ns,
  completedAt: ns,
  durationMs: nn,
  timingScope: z.enum(['ssh-exec', 'host-dispatch', 'unavailable']),
  requestedAtEstimated: nb,

  deviceId: ns,
  deviceLabel: ns,
  deviceSource: z.enum(['profile', 'exec-host', 'unknown']),
  host: ns,
  username: ns,
  cwd: ns,

  summary: z.string().max(9200),
  /** Optional operator-facing purpose supplied by the invoking tool's own arguments. Never used for classification or target inference. */
  purposeHint: z.string().max(160).nullable().optional().default(null),
  /** Optional ordered, already-projected target fragments of one outer call. Legacy rows omit this field. */
  fragments: z.array(z.any()).max(32).nullable().optional().default(null),
  operations: z.array(z.any()).max(MAX_OPERATIONS_PER_TRACE).nullable().optional().default(null),
  operationsRecognized: z.number().int().nonnegative().nullable().optional().default(null),
  operationsRetained: z.number().int().nonnegative().nullable().optional().default(null),
  operationsOmitted: z.number().int().nonnegative().nullable().optional().default(null),
  operationsTruncated: nb.optional().default(false),
  operationCoverage: z.record(z.string().max(160), z.object({ recognized: z.number().int().nonnegative(), retained: z.number().int().nonnegative(), omitted: z.number().int().nonnegative(), omittedRisk: z.number().int().nonnegative() })).nullable().optional().default(null),
  turn: z.number().int().nonnegative().nullable().optional().default(null),
  turnEnded: z.boolean().optional().default(false),
  summaryTruncated: nb,
  primary: Effect,
  tags: z.array(Effect).max(8),
  internalUnknown: nb,
  evidence: z.array(z.string().max(400)).max(24),
  ruleVersion: z.string().max(80),

  phase: z.enum(['requested', 'dispatched', 'accepted', 'completed', 'failed', 'undispatched', 'cancelled', 'timeout', 'unknown']),
  exitCode: nn,
  signal: ns,
  errorCategory: ns,
  resultSummary: ns,
  resultTruncated: nb,
  hostOutcome: z.object({ isError: z.boolean(), code: ns, message: ns }).nullable(),
  sshOutcome: z.object({ state: z.string().max(64), exitCode: nn, signal: ns }).nullable(),
  ai: AiAnalysisSchema,
  missingFields: z.array(z.string().max(80)).max(64),
  updatedAt: z.string(),
})

export const MetaSchema = z.object({ value: z.unknown() })

/**
 * Equivalent to defineDomain/domainTable from @deepseek-ai/dsh-storage-domain.
 * Kept as a literal spec so the local bundle has no private module resolution dependency.
 */
export const sshTraceDomainSpec = Object.freeze({
  name: DOMAIN_NAME,
  version: DOMAIN_VERSION,
  layout: 'single',
  tables: {
    operations: { valueSchema: TraceRecordSchema },
    meta: { valueSchema: MetaSchema },
  },
})

export function makeTraceId(sessionId, callId) {
  return createTraceId(sessionId, callId)
}

/** Disambiguated identity for a reused callId within one session; old base ids remain readable. */
export function makeTraceIdForSeq(sessionId, callId, seq) {
  const h = createHash('sha256').update(`${sessionId ?? 'no-session'}\u0000${callId}\u0000seq:${seq}`, 'utf8').digest('hex')
  return `tr_${h.slice(0, 24)}`
}

import { createHash } from 'node:crypto'
function createTraceId(sessionId, callId) {
  const h = createHash('sha256').update(`${sessionId ?? 'no-session'}\u0000${callId}`, 'utf8').digest('hex')
  return `tr_${h.slice(0, 24)}`
}

export function emptyRecord(fields) {
  const now = new Date().toISOString()
  return TraceRecordSchema.parse({
    schemaVersion: RECORD_SCHEMA_VERSION,
    revision: 0,
    toolName: 'unknown',
    origin: 'observed-external',
    external: false,
    isPtc: false,
    confidence: 'unverified',
    sourceSessionId: null, rootSessionId: null, parentSessionId: null, agentId: null, agentLabel: null,
    callId: 'unknown', rootCallId: null, parentCallId: null, subCallId: null,
    startSeq: null, inherited: false, relationPending: false,
    requestedAt: now, observedAt: now, startedAt: null, acceptedAt: null, completedAt: null,
    durationMs: null, timingScope: 'unavailable', requestedAtEstimated: true,
    deviceId: null, deviceLabel: null, deviceSource: 'unknown', host: null, username: null, cwd: null,
    summary: '', purposeHint: null, fragments: null, operations: null, turn: null, turnEnded: false, summaryTruncated: false, primary: 'run', tags: ['run'], internalUnknown: true,
    evidence: ['信息尚未获取'], ruleVersion: 'ssh-trace-rules-v1',
    phase: 'requested', exitCode: null, signal: null, errorCategory: null, resultSummary: null,
    resultTruncated: false, hostOutcome: null, sshOutcome: null, ai: null, missingFields: [], updatedAt: now,
    ...fields,
  })
}
