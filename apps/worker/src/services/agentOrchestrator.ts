import {
  BearAgentOutputSchema,
  BullAgentOutputSchema,
  QuantAgentOutputSchema,
  RiskVerdictSchema,
  type BearAgentOutput,
  type BullAgentOutput,
  type DeskReport,
  type DeskRequest,
  type QuantAgentOutput,
  type RiskVerdict,
  type SSEEvent,
} from '@nextrate/shared';
import type { Env } from '../types.js';
import { buildModelChain, runGroqStructured } from './groqClient.js';

const QUANT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'agent',
    'headline',
    'technicalBias',
    'summary',
    'keyObservations',
    'keyZones',
  ],
  properties: {
    agent: { type: 'string', enum: ['quant'] },
    headline: { type: 'string' },
    technicalBias: { type: 'string', enum: ['Bullish', 'Bearish', 'Neutral'] },
    summary: { type: 'string' },
    keyObservations: {
      type: 'array',
      items: { type: 'string' },
    },
    keyZones: {
      type: 'object',
      additionalProperties: false,
      required: ['support', 'resistance'],
      properties: {
        support: { type: 'number' },
        resistance: { type: 'number' },
      },
    },
  },
};

const BULL_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'agent',
    'headline',
    'catalystThesis',
    'entryTrigger',
    'upsideTarget',
    'confidence',
  ],
  properties: {
    agent: { type: 'string', enum: ['bull'] },
    headline: { type: 'string' },
    catalystThesis: { type: 'string' },
    entryTrigger: { type: 'string' },
    upsideTarget: { type: 'number' },
    confidence: { type: 'number' },
  },
};

const BEAR_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'agent',
    'headline',
    'skepticThesis',
    'exhaustionSignals',
    'downsideRiskLevel',
    'conflictScore',
  ],
  properties: {
    agent: { type: 'string', enum: ['bear'] },
    headline: { type: 'string' },
    skepticThesis: { type: 'string' },
    exhaustionSignals: {
      type: 'array',
      items: { type: 'string' },
    },
    downsideRiskLevel: { type: 'number' },
    conflictScore: { type: 'number' },
  },
};

const RISK_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'agent',
    'bias',
    'conviction',
    'executiveSummary',
    'safetyMode',
    'safetyReason',
    'actionStatus',
    'conflictScore',
    'levels',
  ],
  properties: {
    agent: { type: 'string', enum: ['risk'] },
    bias: { type: 'string', enum: ['Bullish', 'Bearish', 'Neutral'] },
    conviction: { type: 'number' },
    executiveSummary: { type: 'string' },
    safetyMode: { type: 'boolean' },
    safetyReason: { type: ['string', 'null'] },
    actionStatus: {
      type: 'string',
      enum: ['ACTIONABLE', 'CAUTION', 'OBSERVATION_ONLY'],
    },
    conflictScore: { type: 'number' },
    levels: {
      type: 'object',
      additionalProperties: false,
      required: ['resistance', 'target', 'support', 'invalidation'],
      properties: {
        resistance: { type: 'number' },
        target: { type: 'number' },
        support: { type: 'number' },
        invalidation: { type: 'number' },
      },
    },
  },
};

function sanitizePriceLevel(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Number(value.toPrecision(6));
}

function applyDeterministicCircuitBreaker(
  req: DeskRequest,
  bear: BearAgentOutput,
  verdict: RiskVerdict,
): RiskVerdict {
  const atrPct = req.telemetry.atrPercent ?? 0;
  const extremeVolatility =
    atrPct >= 3.5 || req.telemetry.regime === 'Extreme Volatility';
  const highConflict =
    bear.conflictScore >= 72 || verdict.conflictScore >= 72;

  const reasons: string[] = [];
  if (extremeVolatility) {
    reasons.push(
      `Volatility circuit breaker active (ATR ${atrPct.toFixed(2)}%, regime: ${req.telemetry.regime})`,
    );
  }
  if (highConflict) {
    reasons.push(
      `High Bull/Bear signal conflict (${Math.max(bear.conflictScore, verdict.conflictScore)}/100)`,
    );
  }

  const safetyTriggered = extremeVolatility || highConflict || verdict.safetyMode;
  const spot = req.spotPrice;

  return {
    ...verdict,
    conviction: Math.min(100, Math.max(0, Math.round(verdict.conviction))),
    conflictScore: Math.min(
      100,
      Math.max(0, Math.round(Math.max(verdict.conflictScore, bear.conflictScore))),
    ),
    safetyMode: safetyTriggered,
    actionStatus: safetyTriggered ? 'OBSERVATION_ONLY' : verdict.actionStatus,
    safetyReason: safetyTriggered
      ? reasons.length > 0
        ? reasons.join(' • ')
        : verdict.safetyReason ?? 'Elevated structural uncertainty detected.'
      : null,
    levels: {
      resistance: sanitizePriceLevel(verdict.levels.resistance, spot * 1.02),
      target: sanitizePriceLevel(verdict.levels.target, spot * 1.04),
      support: sanitizePriceLevel(verdict.levels.support, spot * 0.98),
      invalidation: sanitizePriceLevel(verdict.levels.invalidation, spot * 0.96),
    },
  };
}

export async function orchestrateDesk(
  env: Env,
  req: DeskRequest,
  emit: (event: SSEEvent) => Promise<void>,
): Promise<DeskReport> {
  const tier = req.mode === 'deep' ? 'deep' : 'fast';
  const primaryModel = buildModelChain(env, tier)[0] ?? 'openai/gpt-oss-20b';
  const telemetryJson = JSON.stringify(req.telemetry);

  // 1. Quant Analyst Agent
  await emit({
    event: 'agent_start',
    data: {
      agent: 'quant',
      label: 'Quant Analyst evaluating live telemetry…',
      model: primaryModel,
    },
  });

  const quantRes = await runGroqStructured({
    env,
    tier,
    schemaName: 'quant_agent_output',
    jsonSchema: QUANT_JSON_SCHEMA,
    zodSchema: QuantAgentOutputSchema,
    systemPrompt:
      'You are the Quant Analyst on an institutional crypto/FX desk. Base every claim strictly on the supplied QuantTelemetry JSON. Never invent numbers. Output 2-5 crisp keyObservations and exact numeric support/resistance zones.',
    userPrompt: `Analyze ${req.symbol} (${req.timeframe}) at spotPrice=${req.spotPrice}, change24hPercent=${req.change24hPercent ?? 0}.\nQuantTelemetry=${telemetryJson}`,
  });
  const quant: QuantAgentOutput = {
    ...quantRes.data,
    keyObservations: quantRes.data.keyObservations.slice(0, 5),
  };
  await emit({ event: 'agent_result', data: quant });

  // 2. Bull Catalyst Agent
  await emit({
    event: 'agent_start',
    data: {
      agent: 'bull',
      label: 'Bull Catalyst framing upside trigger…',
      model: primaryModel,
    },
  });

  const bullRes = await runGroqStructured({
    env,
    tier,
    schemaName: 'bull_agent_output',
    jsonSchema: BULL_JSON_SCHEMA,
    zodSchema: BullAgentOutputSchema,
    systemPrompt:
      'You are the Bull Catalyst strategist. Build the strongest disciplined upside thesis grounded in the QuantTelemetry and Quant Analyst findings. Specify a concrete entryTrigger and realistic numeric upsideTarget > 0.',
    userPrompt: `Pair: ${req.symbol} (${req.timeframe}) spot=${req.spotPrice}\nQuantTelemetry=${telemetryJson}\nQuantReport=${JSON.stringify(quant)}`,
  });
  const bull: BullAgentOutput = bullRes.data;
  await emit({ event: 'agent_result', data: bull });

  // 3. Bear Skeptic Agent
  await emit({
    event: 'agent_start',
    data: {
      agent: 'bear',
      label: 'Bear Skeptic stress-testing exhaustion & traps…',
      model: primaryModel,
    },
  });

  const bearRes = await runGroqStructured({
    env,
    tier,
    schemaName: 'bear_agent_output',
    jsonSchema: BEAR_JSON_SCHEMA,
    zodSchema: BearAgentOutputSchema,
    systemPrompt:
      'You are the Bear Skeptic. Stress-test the Bull thesis for overbought exhaustion, resistance traps, regime chop, and downside breakdown levels. Provide 1-4 exhaustionSignals, numeric downsideRiskLevel, and conflictScore (0-100).',
    userPrompt: `Pair: ${req.symbol} (${req.timeframe}) spot=${req.spotPrice}\nQuantTelemetry=${telemetryJson}\nQuantReport=${JSON.stringify(quant)}\nBullThesis=${JSON.stringify(bull)}`,
  });
  const bear: BearAgentOutput = {
    ...bearRes.data,
    exhaustionSignals: bearRes.data.exhaustionSignals.slice(0, 4),
  };
  await emit({ event: 'agent_result', data: bear });

  // 4. Chief Risk Officer (CRO) + NoFx Safety Kill-Switch
  await emit({
    event: 'agent_start',
    data: {
      agent: 'risk',
      label: 'Chief Risk Officer synthesizing verdict & safety gates…',
      model: primaryModel,
    },
  });

  const riskRes = await runGroqStructured({
    env,
    tier,
    schemaName: 'risk_verdict_output',
    jsonSchema: RISK_JSON_SCHEMA,
    zodSchema: RiskVerdictSchema,
    systemPrompt:
      'You are the Chief Risk Officer (CRO). Synthesize the Quant, Bull, and Bear debate into a disciplined final verdict. Set safetyMode=true and actionStatus="OBSERVATION_ONLY" whenever volatility is elevated or Bull/Bear signals conflict sharply. Output exact numeric chart levels (resistance, target, support, invalidation) relative to spotPrice.',
    userPrompt: `Pair: ${req.symbol} (${req.timeframe}) spot=${req.spotPrice}\nQuantTelemetry=${telemetryJson}\nQuant=${JSON.stringify(quant)}\nBull=${JSON.stringify(bull)}\nBear=${JSON.stringify(bear)}`,
  });

  const verdict = applyDeterministicCircuitBreaker(req, bear, riskRes.data);
  await emit({ event: 'verdict', data: verdict });

  const report: DeskReport = {
    id: crypto.randomUUID(),
    symbol: req.symbol,
    timeframe: req.timeframe,
    mode: req.mode,
    createdAt: Date.now(),
    cached: false,
    modelUsed: riskRes.modelUsed,
    quant,
    bull,
    bear,
    verdict,
  };

  await emit({ event: 'done', data: report });
  return report;
}
