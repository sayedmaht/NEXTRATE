import { adx, atr, bb, bbw, dc, ema, sma } from 'indicatorts';
import type { Candle } from './market.js';

export type PlaybookStatus = 'MATCHING NOW' | 'FORMING' | 'NOT ALIGNED';

export interface PlaybookRuleResult {
  label: string;
  passed: boolean;
  detail: string;
}

export interface TraderStrategyEvaluation {
  id: string;
  traderName: string;
  credentialBadge: string;
  strategyName: string;
  status: PlaybookStatus;
  passedCount: number;
  totalRules: number;
  rules: PlaybookRuleResult[];
  plainSummary: string;
}

function safeLast(arr: number[], offset = 0): number {
  const idx = arr.length - 1 - offset;
  if (idx < 0 || idx >= arr.length) return NaN;
  const val = arr[idx];
  return Number.isFinite(val) ? val : NaN;
}

function evaluateStatus(passed: number, total: number): PlaybookStatus {
  if (passed === total) return 'MATCHING NOW';
  if (passed >= Math.ceil(total * 0.6)) return 'FORMING';
  return 'NOT ALIGNED';
}

export function evaluateTraderPlaybook(
  candles: Candle[],
): TraderStrategyEvaluation[] {
  if (candles.length < 30) return [];

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume);

  const lastClose = closes[closes.length - 1];
  const prevClose = closes[closes.length - 2] ?? lastClose;
  const lastVol = volumes[volumes.length - 1] ?? 0;

  const sma20 = sma(closes, { period: 20 });
  const sma50 = sma(closes, { period: 50 });
  const sma150 = sma(closes, { period: Math.min(150, closes.length) });
  const sma200 = sma(closes, { period: Math.min(200, closes.length) });
  const ema20 = ema(closes, { period: 20 });
  const volSma20 = sma(volumes, { period: 20 });

  const adxRes = adx(highs, lows, closes, { period: 14 });
  const atrRes = atr(highs, lows, closes, { period: 14 });
  const dc20 = dc(closes.slice(0, -1), { period: 20 });
  const dc10 = dc(closes.slice(0, -1), { period: 10 });
  const bb20 = bb(closes, { period: 20 });
  const bbw20 = bbw(bb20, { period: 20 });

  const ma20Val = safeLast(sma20);
  const ma50Val = safeLast(sma50);
  const ma150Val = safeLast(sma150);
  const ma150Prev = safeLast(sma150, 5);
  const ma200Val = safeLast(sma200);
  const ema20Val = safeLast(ema20);
  const avgVol20 = safeLast(volSma20);
  const adxVal = safeLast(adxRes.adx);
  const plusDi = safeLast(adxRes.plusDi);
  const minusDi = safeLast(adxRes.minusDi);
  const atrVal = safeLast(atrRes.atrLine);
  const dc20High = safeLast(dc20.upper);
  const dc10Low = safeLast(dc10.lower);
  const bbWidthVal = safeLast(bbw20.width);
  const bbWidthEma = safeLast(bbw20.widthEma);
  const bbUpper = safeLast(bb20.upper);

  // Recent 10-bar ATR vs 30-bar ATR for VCP contraction
  const recentAtr = atrRes.atrLine.slice(-10).filter(Number.isFinite);
  const priorAtr = atrRes.atrLine.slice(-40, -10).filter(Number.isFinite);
  const avgRecentAtr =
    recentAtr.length > 0
      ? recentAtr.reduce((a, b) => a + b, 0) / recentAtr.length
      : atrVal;
  const avgPriorAtr =
    priorAtr.length > 0
      ? priorAtr.reduce((a, b) => a + b, 0) / priorAtr.length
      : atrVal;

  // Darvas Box boundaries (bars -25 to -2)
  const boxSlice = candles.slice(-26, -1);
  const boxHigh =
    boxSlice.length > 0 ? Math.max(...boxSlice.map((c) => c.high)) : lastClose;
  const boxLow =
    boxSlice.length > 0 ? Math.min(...boxSlice.map((c) => c.low)) : lastClose;

  // 1. Richard Dennis & William Eckhardt (Turtle Traders)
  const turtleRules: PlaybookRuleResult[] = [
    {
      label: 'Above 20-bar Donchian High',
      passed: Number.isFinite(dc20High) && lastClose > dc20High,
      detail: Number.isFinite(dc20High)
        ? `Close ${lastClose.toFixed(2)} vs 20H ${dc20High.toFixed(2)}`
        : 'Warming up',
    },
    {
      label: 'Above 10-bar Exit Floor',
      passed: Number.isFinite(dc10Low) && lastClose > dc10Low,
      detail: Number.isFinite(dc10Low)
        ? `Floor ${dc10Low.toFixed(2)}`
        : 'Warming up',
    },
    {
      label: 'Healthy ATR Expansion (>0.4%)',
      passed: Number.isFinite(atrVal) && (atrVal / lastClose) * 100 >= 0.4,
      detail: Number.isFinite(atrVal)
        ? `ATR ${((atrVal / lastClose) * 100).toFixed(2)}%`
        : '—',
    },
  ];

  // 2. Mark Minervini (SEPA + VCP)
  const sepaRules: PlaybookRuleResult[] = [
    {
      label: 'Price above 50 & 150 MA',
      passed: lastClose > ma50Val && lastClose > ma150Val,
      detail: `50MA ${ma50Val.toFixed(2)} • 150MA ${ma150Val.toFixed(2)}`,
    },
    {
      label: 'Trend Stack (50MA > 150MA ≥ 200MA)',
      passed: ma50Val > ma150Val && ma150Val >= ma200Val * 0.995,
      detail: `200MA ${ma200Val.toFixed(2)}`,
    },
    {
      label: 'VCP Volatility Contraction',
      passed: avgRecentAtr <= avgPriorAtr * 1.02,
      detail: `Recent ATR ${avgRecentAtr.toFixed(2)} vs Prior ${avgPriorAtr.toFixed(2)}`,
    },
  ];

  // 3. Paul Tudor Jones (200 MA Defense)
  const ptjRules: PlaybookRuleResult[] = [
    {
      label: 'Price above 200-Period MA',
      passed: lastClose > ma200Val,
      detail: `Spot ${lastClose.toFixed(2)} vs 200MA ${ma200Val.toFixed(2)}`,
    },
    {
      label: 'Short Trend > 200MA (20MA > 200MA)',
      passed: ma20Val > ma200Val,
      detail: `20MA ${ma20Val.toFixed(2)}`,
    },
    {
      label: 'Controlled Pullback Risk (ATR < 4%)',
      passed: Number.isFinite(atrVal) && (atrVal / lastClose) * 100 < 4,
      detail: `ATR ${((atrVal / lastClose) * 100).toFixed(2)}%`,
    },
  ];

  // 4. Stan Weinstein (Stage 2 Breakout)
  const stage2Rules: PlaybookRuleResult[] = [
    {
      label: 'Price above 150-Period MA',
      passed: lastClose > ma150Val,
      detail: `150MA ${ma150Val.toFixed(2)}`,
    },
    {
      label: '150MA Sloping Upward',
      passed: Number.isFinite(ma150Prev) && ma150Val > ma150Prev,
      detail: `${ma150Val.toFixed(2)} vs ${ma150Prev.toFixed(2)}`,
    },
    {
      label: 'Volume Surge (>1.25× 20-bar avg)',
      passed: avgVol20 > 0 && lastVol >= avgVol20 * 1.25,
      detail: `Vol ${(lastVol / Math.max(1, avgVol20)).toFixed(2)}× avg`,
    },
  ];

  // 5. Nicolas Darvas (Darvas Box)
  const darvasRules: PlaybookRuleResult[] = [
    {
      label: 'Breaking Above Box Ceiling',
      passed: lastClose >= boxHigh * 0.995,
      detail: `Box High ${boxHigh.toFixed(2)}`,
    },
    {
      label: 'Holding Box Floor Support',
      passed: lastClose > boxLow,
      detail: `Box Floor ${boxLow.toFixed(2)}`,
    },
    {
      label: 'Upward Close Confirmation',
      passed: lastClose > prevClose,
      detail: `${(((lastClose - prevClose) / prevClose) * 100).toFixed(2)}% bar`,
    },
  ];

  // 6. Linda Raschke (Holy Grail Pullback)
  const nearEma20 =
    Number.isFinite(ema20Val) &&
    Math.abs(lastClose - ema20Val) / ema20Val <= 0.018;
  const raschkeRules: PlaybookRuleResult[] = [
    {
      label: 'Strong Trend (ADX > 30)',
      passed: Number.isFinite(adxVal) && adxVal > 30,
      detail: Number.isFinite(adxVal) ? `ADX ${adxVal.toFixed(1)}` : '—',
    },
    {
      label: 'Pullback Touching 20 EMA Zone',
      passed: nearEma20,
      detail: `20EMA ${ema20Val.toFixed(2)}`,
    },
    {
      label: 'Directional Trend Bias (+DI vs -DI)',
      passed: Number.isFinite(plusDi) && plusDi > minusDi,
      detail: `+DI ${plusDi.toFixed(1)} / -DI ${minusDi.toFixed(1)}`,
    },
  ];

  // 7. John Bollinger (Bollinger Squeeze Expansion)
  const squeezeCompressed =
    Number.isFinite(bbWidthVal) &&
    Number.isFinite(bbWidthEma) &&
    bbWidthVal <= bbWidthEma * 0.95;
  const bbRules: PlaybookRuleResult[] = [
    {
      label: 'Band Width Compressed (< EMA)',
      passed: squeezeCompressed,
      detail: `Width ${(bbWidthVal * 100).toFixed(2)}% vs Avg ${(bbWidthEma * 100).toFixed(2)}%`,
    },
    {
      label: 'Testing Upper Band Expansion',
      passed: Number.isFinite(bbUpper) && lastClose >= bbUpper * 0.99,
      detail: `Upper BB ${bbUpper.toFixed(2)}`,
    },
    {
      label: 'Price Above 20 SMA Midline',
      passed: lastClose > ma20Val,
      detail: `Mid ${ma20Val.toFixed(2)}`,
    },
  ];

  // 8. Jesse Livermore (Pivotal Point Breakout)
  const livermoreRules: PlaybookRuleResult[] = [
    {
      label: 'Pivotal High Break (Near Box High)',
      passed: lastClose >= boxHigh * 0.992,
      detail: `Pivot ${boxHigh.toFixed(2)}`,
    },
    {
      label: 'Surging Tape Volume (>1.35× Avg)',
      passed: avgVol20 > 0 && lastVol >= avgVol20 * 1.35,
      detail: `${(lastVol / Math.max(1, avgVol20)).toFixed(2)}× avg vol`,
    },
    {
      label: 'Line of Least Resistance Up (50MA)',
      passed: lastClose > ma50Val && lastClose > prevClose,
      detail: `50MA ${ma50Val.toFixed(2)}`,
    },
  ];

  const rawDefs: Array<Omit<TraderStrategyEvaluation, 'status' | 'passedCount' | 'totalRules'>> = [
    {
      id: 'turtle_breakout',
      traderName: 'Richard Dennis & William Eckhardt',
      credentialBadge: 'Turtle Traders ($175M+ Run)',
      strategyName: '20-Bar Donchian Breakout + ATR Unit',
      rules: turtleRules,
      plainSummary:
        'Buys strength when price breaks above the highest close of the last 20 candles, using ATR to keep risk uniform.',
    },
    {
      id: 'minervini_sepa',
      traderName: 'Mark Minervini',
      credentialBadge: '2x U.S. Investing Champion',
      strategyName: 'SEPA Trend + Volatility Contraction (VCP)',
      rules: sepaRules,
      plainSummary:
        'Targets assets already in a confirmed uptrend where price swings tighten cleanly before an explosive move.',
    },
    {
      id: 'ptj_200ma',
      traderName: 'Paul Tudor Jones',
      credentialBadge: 'Tudor Investment Corp Founder',
      strategyName: '200-Period Moving Average Defense',
      rules: ptjRules,
      plainSummary:
        'Refuses to fight downtrends: stays constructive only above the 200-period moving average with disciplined downside stops.',
    },
    {
      id: 'weinstein_stage2',
      traderName: 'Stan Weinstein',
      credentialBadge: 'Stage Analysis Pioneer',
      strategyName: 'Stage 2 Rising-MA Volume Breakout',
      rules: stage2Rules,
      plainSummary:
        'Looks for a rising long-term average paired with heavy buyer volume confirming institutional accumulation.',
    },
    {
      id: 'darvas_box',
      traderName: 'Nicolas Darvas',
      credentialBadge: '$10k → $2M Documented Run',
      strategyName: 'Darvas Box Ceiling Breakout',
      rules: darvasRules,
      plainSummary:
        'Treats sideways consolidation like a stacked box and enters only when buyers push price cleanly out the top.',
    },
    {
      id: 'raschke_holy_grail',
      traderName: 'Linda Raschke',
      credentialBadge: '40+ Year Market Wizard',
      strategyName: 'Holy Grail Pullback to 20 EMA',
      rules: raschkeRules,
      plainSummary:
        'Instead of chasing spikes, waits for a strong trend (ADX > 30) to pause and kiss the 20 EMA for a low-risk entry.',
    },
    {
      id: 'bollinger_squeeze',
      traderName: 'John Bollinger',
      credentialBadge: 'Creator of Bollinger Bands',
      strategyName: 'Bollinger Width Squeeze Expansion',
      rules: bbRules,
      plainSummary:
        'Quiet markets precede fast moves: tracks tightly coiled bands ready to expand above the midline.',
    },
    {
      id: 'livermore_pivotal',
      traderName: 'Jesse Livermore',
      credentialBadge: 'Classic Tape-Reading Legend',
      strategyName: 'Pivotal Point Volume Surge',
      rules: livermoreRules,
      plainSummary:
        'Waits patiently for a decisive pivotal price break backed by unmistakable volume expansion.',
    },
  ];

  return rawDefs.map((def) => {
    const passedCount = def.rules.filter((r) => r.passed).length;
    const totalRules = def.rules.length;
    return {
      ...def,
      passedCount,
      totalRules,
      status: evaluateStatus(passedCount, totalRules),
    };
  });
}
