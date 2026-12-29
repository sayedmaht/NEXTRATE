import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useSeoMeta } from '../hooks/useSeoMeta';

interface PrivacyPageProps {
  onBackHome: () => void;
}

export function PrivacyPage({ onBackHome }: PrivacyPageProps) {
  useSeoMeta({
    title: 'Privacy Policy — NextRate AI',
    description:
      'Learn how NextRate AI handles Supabase account data, Razorpay payment processing, guest AI rate limits, and data deletion requests.',
    canonicalPath: '/privacy',
    noindex: false,
  });

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <div className="neu-card-lg bg-[#FFFFFF] p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 border-2 border-[#111111] bg-[#BAE6FD] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#111111]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Privacy &amp; Data Protection</span>
        </div>

        <h2 className="font-display mt-3 text-2xl font-black uppercase text-[#111111]">
          Privacy Policy
        </h2>
        <p className="mt-1 text-xs font-bold text-[#52525B]">
          Effective Date: December 29, 2026 • NextRate AI
        </p>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-[#3F3F46]">
          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              1. Guest Mode &amp; Zero-Signup Browsing
            </h3>
            <p className="mt-1.5">
              You can use NextRate AI&rsquo;s Live Converter, 500+ asset Markets
              feed, TradingView Pro Charts, Quant Telemetry, and Trader Playbooks
              without creating an account. Preferences such as recent converter
              picks, pinned assets, and theme settings remain stored locally in
              your browser&rsquo;s <code>localStorage</code>.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              2. Data Stored in Supabase (Signed-In Users Only)
            </h3>
            <p className="mt-1.5">
              When you choose to sign in, NextRate AI stores your account email
              and authentication metadata via Supabase Auth alongside the cloud
              records you explicitly create: Watchlist symbols, Price Alerts
              (including optional webhook URLs or Telegram Chat IDs), Portfolio
              holdings, Saved AI Market Desk reports, and subscription plan
              status. All database tables enforce strict PostgreSQL Row-Level
              Security (RLS).
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              3. Payments Handled Directly by Razorpay
            </h3>
            <p className="mt-1.5">
              Pro subscription payments are processed directly by{' '}
              <strong>Razorpay</strong>. NextRate AI never collects, processes,
              or stores your credit/debit card numbers, UPI PINs, or netbanking
              credentials on our servers—we only store verified Razorpay order
              and payment reference IDs to activate your subscription.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              4. Anonymous Guest AI Rate Limiting &amp; Analytics
            </h3>
            <p className="mt-1.5">
              To prevent automated abuse of free AI endpoints, unauthenticated
              requests to Quick AI Scans and Playbook explanations are metered
              using ephemeral daily IP counters at the Cloudflare edge without
              building advertising profiles.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              5. Data Deletion &amp; Contact
            </h3>
            <p className="mt-1.5">
              You can delete individual Watchlist items, Price Alerts, Portfolio
              holdings, and Saved AI Reports directly inside the app at any
              time. To request full account deletion from Supabase, contact{' '}
              <span className="font-bold text-[#111111]">
                sayedmahtab3@gmail.com
              </span>{' '}
              from your registered account email.
            </p>
          </section>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="neu-btn mt-6 inline-flex items-center gap-2 bg-[#FDE047] px-4 py-2 text-xs font-bold uppercase text-[#111111]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Terminal</span>
        </button>
      </div>
    </article>
  );
}
