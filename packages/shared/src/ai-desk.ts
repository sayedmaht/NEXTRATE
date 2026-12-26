import { z } from 'zod';
import { TimeframeSchema } from './market.js';
import { QuantTelemetrySchema } from './telemetry.js';

export const DeskModeSchema = z.enum(['quick', 'deep']);
export type DeskMode = z.infer<typeof DeskModeSchema>;

export const AgentRoleSchema = z.enum(['quant', 'bull', 'bear', 'risk']);
export type AgentRole = z.infer<typeof AgentRoleSchema>;

export const BiasSchema = z.enum(['Bullish', 'Bearish', 'Neutral']);
export type Bias = z.infer<typeof BiasSchema>;

export const ActionStatusSchema = z.enum(['ACTIONABLE', 'CAUTION', 'OBSERVATION_ONLY']);
export type ActionStatus = z.infer<typeof ActionStatusSchema>;

export const ChartLevelsSchema = z.object({
  resistance: z.number().positive(),
  target: z.number().positive(),
  support: z.number().positive(),
  invalidation: z.number().positive(),
});
export type ChartLevels = z.infer<typeof ChartLevelsSchema>;

export const QuantAgentOutputSchema = z.object({
  agent: z.literal('quant'),
  headline: z.string(),
  technicalBias: BiasSchema,
  summary: z.string(),
  keyObservations: z.array(z.string()).min(2).max(5),
  keyZones: z.object({
    support: z.number().positive(),
    resistance: z.number().positive(),
  }),
});
export type QuantAgentOutput = z.infer<typeof QuantAgentOutputSchema>;

export const BullAgentOutputSchema = z.object({
  agent: z.literal('bull'),
  headline: z.string(),
  catalystThesis: z.string(),
  entryTrigger: z.string(),
  upsideTarget: z.number().positive(),
  confidence: z.number().min(0).max(100),
});
export type BullAgentOutput = z.infer<typeof BullAgentOutputSchema>;

export const BearAgentOutputSchema = z.object({
  agent: z.literal('bear'),
  headline: z.string(),
  skepticThesis: z.string(),
  exhaustionSignals: z.array(z.string()).min(1).max(4),
  downsideRiskLevel: z.number().positive(),
  conflictScore: z.number().min(0).max(100),
});
export type BearAgentOutput = z.infer<typeof BearAgentOutputSchema>;

export const RiskVerdictSchema = z.object({
  agent: z.literal('risk'),
  bias: BiasSchema,
  conviction: z.number().min(0).max(100),
  executiveSummary: z.string(),
  safetyMode: z.boolean(),
  safetyReason: z.string().nullable(),
  actionStatus: ActionStatusSchema,
  conflictScore: z.number().min(0).max(100),
  levels: ChartLevelsSchema,
});
export type RiskVerdict = z.infer<typeof RiskVerdictSchema>;

export const DeskRequestSchema = z.object({
  symbol: z.string().min(2).max(20),
  timeframe: TimeframeSchema,
  mode: DeskModeSchema,
  telemetry: QuantTelemetrySchema,
  spotPrice: z.number().positive(),
  change24hPercent: z.number().optional(),
});
export type DeskRequest = z.infer<typeof DeskRequestSchema>;

export const DeskReportSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  timeframe: TimeframeSchema,
  mode: DeskModeSchema,
  createdAt: z.number().int(),
  cached: z.boolean(),
  modelUsed: z.string(),
  quant: QuantAgentOutputSchema,
  bull: BullAgentOutputSchema,
  bear: BearAgentOutputSchema,
  verdict: RiskVerdictSchema,
});
export type DeskReport = z.infer<typeof DeskReportSchema>;

export const SSEEventSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('agent_start'),
    data: z.object({
      agent: AgentRoleSchema,
      label: z.string(),
      model: z.string(),
    }),
  }),
  z.object({
    event: z.literal('agent_result'),
    data: z.union([QuantAgentOutputSchema, BullAgentOutputSchema, BearAgentOutputSchema]),
  }),
  z.object({
    event: z.literal('verdict'),
    data: RiskVerdictSchema,
  }),
  z.object({
    event: z.literal('done'),
    data: DeskReportSchema,
  }),
  z.object({
    event: z.literal('error'),
    data: z.object({
      message: z.string(),
      code: z.string().optional(),
    }),
  }),
]);
export type SSEEvent = z.infer<typeof SSEEventSchema>;

export function sanitizeUserChatText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\|[^|]*\|>/g, '')
    .replace(/\[\/?(INST|SYS)\]/gi, '')
    .trim();
}

export const ChatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(2000),
  })
  .superRefine((msg, ctx) => {
    const cleaned = sanitizeUserChatText(msg.content);
    if (cleaned.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Message cannot be empty or control characters only',
        path: ['content'],
      });
    }
    if (msg.role === 'user' && cleaned.length > 400) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Message must be 400 characters or fewer',
        path: ['content'],
      });
    }
  });
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatRequestSchema = z.object({
  symbol: z.string().min(2).max(20),
  timeframe: TimeframeSchema,
  spotPrice: z.number().positive(),
  change24hPercent: z.number().optional(),
  fiatContext: z
    .object({
      from: z.string(),
      to: z.string(),
      rate: z.number().positive(),
    })
    .optional(),
  telemetry: QuantTelemetrySchema.nullable(),
  messages: z.array(ChatMessageSchema).min(1).max(20),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatResponseSchema = z.object({
  reply: z.string(),
  modelUsed: z.string(),
  keyLevels: z
    .object({
      support: z.number().nullable(),
      resistance: z.number().nullable(),
    })
    .optional(),
  disclaimer: z.string(),
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
