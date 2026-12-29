import { ArrowLeft, FileCheck2 } from 'lucide-react';
import { useSeoMeta } from '../hooks/useSeoMeta';

interface TermsPageProps {
  onBackHome: () => void;
}

export function TermsPage({ onBackHome }: TermsPageProps) {
  useSeoMeta({
    title: 'Terms of Service — NextRate AI',
    description:
      'NextRate AI Terms of Service covering Free and Pro tiers, acceptable usage, live data feeds, and financial analysis disclaimers.',
    canonicalPath: '/terms',
    noindex: false,
  });

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <div className="neu-card-lg bg-[#FFFFFF] p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 border-2 border-[#111111] bg-[#FDE047] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#111111]">
          <FileCheck2 className="h-3.5 w-3.5" />
          <span>Terms &amp; Compliance</span>
        </div>

        <h2 className="font-display mt-3 text-2xl font-black uppercase text-[#111111]">
          Terms of Service
        </h2>
        <p className="mt-1 text-xs font-bold text-[#52525B]">
          Effective Date: December 29, 2026 • NextRate AI
        </p>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-[#3F3F46]">
          <section className="border-2 border-[#111111] bg-[#FFFBEB] p-4 shadow-[3px_3px_0px_#111111]">
            <h3 className="font-display text-base font-bold uppercase text-[#BE123C]">
              Important Financial Disclaimer
            </h3>
            <p className="mt-1.5 font-medium text-[#111111]">
              NextRate AI provides live market data, technical indicator math,
              and AI-assisted market commentary strictly for informational and
              educational purposes only — nothing on this platform constitutes
              financial, investment, trading, tax, or legal advice. Always
              conduct independent due diligence before making financial
              decisions.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              1. Free &amp; Pro Subscriptions
            </h3>
            <p className="mt-1.5">
              Core conversion, live WebSocket price feeds, charts, and quant
              telemetry are available free of charge. Pro subscriptions unlock
              expanded AI Market Desk scans, Multi-Timeframe Confluence, Pro
              Screener presets, Risk &amp; Backtesting tools, Portfolio CSV
              exports, and Cloud Webhook/Telegram alerts for the active billing
              duration.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              2. Market Data Accuracy
            </h3>
            <p className="mt-1.5">
              Real-time prices and candles are streamed from public third-party
              sources (Binance Vision, Coinbase, Bybit, OKX, Gate.io, Yahoo
              Finance, and fawazahmed0/exchange-api). While automatic failover is
              built in, NextRate AI cannot guarantee uninterrupted upstream feed
              availability during exchange outages.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              3. Acceptable Use
            </h3>
            <p className="mt-1.5">
              Automated scraping, bypassing rate limits or daily AI quotas,
              attempting unauthorized access to user or admin endpoints, or
              configuring internal/private webhook endpoints (SSRF) is strictly
              prohibited and may result in immediate IP or account restriction.
            </p>
          </section>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="neu-btn mt-6 inline-flex items-center gap-2 bg-[#0369A1] px-4 py-2 text-xs font-bold uppercase text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Terminal</span>
        </button>
      </div>
    </article>
  );
}
