import { z } from 'zod';

export const PlanTierSchema = z.enum(['free', 'pro']);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const FeatureFlagKeySchema = z.enum([
  'ai_deep_desk',
  'ai_copilot_chat',
  'crowd_odds_widget',
  'razorpay_billing',
  'maintenance_banner',
]);
export type FeatureFlagKey = z.infer<typeof FeatureFlagKeySchema>;

export const FeatureFlagsSchema = z.object({
  ai_deep_desk: z.boolean().default(true),
  ai_copilot_chat: z.boolean().default(true),
  crowd_odds_widget: z.boolean().default(true),
  razorpay_billing: z.boolean().default(true),
  maintenance_banner: z.boolean().default(false),
});
export type FeatureFlags = z.infer<typeof FeatureFlagsSchema>;

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  ai_deep_desk: true,
  ai_copilot_chat: true,
  crowd_odds_widget: true,
  razorpay_billing: true,
  maintenance_banner: false,
};

export const UpdateFeatureFlagSchema = z.object({
  key: FeatureFlagKeySchema,
  enabled: z.boolean(),
});
export type UpdateFeatureFlagInput = z.infer<typeof UpdateFeatureFlagSchema>;

export const ClientErrorReportSchema = z.object({
  source: z.enum(['web', 'worker']).default('web'),
  route: z.string().max(200).default('/'),
  appVersion: z.string().max(40).default('2.0.0'),
  message: z.string().min(1).max(1000),
  stack: z.string().max(4000).optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type ClientErrorReport = z.infer<typeof ClientErrorReportSchema>;

export const FeatureKeySchema = z.enum([
  'quick_scan',
  'deep_desk',
  'copilot_chat',
  'unlimited_alerts',
  'saved_reports',
]);
export type FeatureKey = z.infer<typeof FeatureKeySchema>;

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().nullable().default(null),
  plan: PlanTierSchema.default('free'),
  is_admin: z.boolean().default(false),
  pro_expires_at: z.string().nullable().default(null),
  daily_ai_scans: z.number().int().nonnegative().default(0),
  last_scan_date: z.string().nullable().default(null),
  created_at: z.string().nullable().optional(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const FeatureGateResultSchema = z.object({
  allowed: z.boolean(),
  reason: z.string().optional(),
  remainingQuickScans: z.number().int().nonnegative().optional(),
  requiresAuth: z.boolean().optional(),
  requiresPro: z.boolean().optional(),
});
export type FeatureGateResult = z.infer<typeof FeatureGateResultSchema>;

export const CreateOrderRequestSchema = z.object({
  planId: z.enum(['pro_monthly', 'pro_annual']).default('pro_monthly'),
});
export type CreateOrderRequest = z.infer<typeof CreateOrderRequestSchema>;

export const CreateOrderResponseSchema = z.object({
  orderId: z.string(),
  amountPaise: z.number().int().positive(),
  currency: z.string(),
  keyId: z.string(),
  planId: z.enum(['pro_monthly', 'pro_annual']),
});
export type CreateOrderResponse = z.infer<typeof CreateOrderResponseSchema>;

export const VerifyPaymentRequestSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
  planId: z.enum(['pro_monthly', 'pro_annual']).default('pro_monthly'),
});
export type VerifyPaymentRequest = z.infer<typeof VerifyPaymentRequestSchema>;

export const VerifyPaymentResponseSchema = z.object({
  verified: z.boolean(),
  plan: PlanTierSchema,
  pro_expires_at: z.string(),
});
export type VerifyPaymentResponse = z.infer<typeof VerifyPaymentResponseSchema>;

export const WatchlistItemSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  symbol: z.string(),
  asset_type: z.enum(['crypto', 'fiat']),
  sort_order: z.number().int(),
  created_at: z.string(),
});
export type WatchlistItem = z.infer<typeof WatchlistItemSchema>;

export const PriceAlertSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  symbol: z.string(),
  target_price: z.number().positive(),
  direction: z.enum(['above', 'below']),
  is_active: z.boolean(),
  triggered_at: z.string().nullable(),
  created_at: z.string(),
});
export type PriceAlert = z.infer<typeof PriceAlertSchema>;

export const SavedReportRowSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  symbol: z.string(),
  timeframe: z.string(),
  bias: z.string(),
  conviction: z.number(),
  safety_mode: z.boolean(),
  payload: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});
export type SavedReportRow = z.infer<typeof SavedReportRowSchema>;

export const FREE_DAILY_QUICK_SCANS = 3;
export const PRO_PLANS = {
  pro_monthly: {
    label: 'Pro Monthly',
    amountPaise: 49900, // ₹499/mo
    currency: 'INR',
    durationDays: 30,
  },
  pro_annual: {
    label: 'Pro Annual',
    amountPaise: 399900, // ₹3,999/yr
    currency: 'INR',
    durationDays: 365,
  },
} as const;
