import { ArrowLeftRight, AlertOctagon } from 'lucide-react';
import { useSeoMeta } from '../hooks/useSeoMeta';

interface NotFoundPageProps {
  onBackToConverter: () => void;
}

export function NotFoundPage({ onBackToConverter }: NotFoundPageProps) {
  useSeoMeta({
    title: '404 — Page Not Found | NextRate AI',
    description: 'The requested NextRate AI page could not be found.',
    canonicalPath: '/',
    noindex: true,
  });

  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="neu-card-lg bg-[#FFFFFF] p-7 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center border-2 border-[#111111] bg-[#FDE047] text-[#111111] shadow-[4px_4px_0px_#111111]">
          <AlertOctagon className="h-7 w-7" />
        </div>

        <div className="mt-4 inline-block border-2 border-[#111111] bg-[#FFE4E6] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[#BE123C]">
          HTTP 404 • NOT FOUND
        </div>

        <h2 className="font-display mt-3 text-2xl font-black uppercase text-[#111111]">
          Page Not Found
        </h2>
        <p className="mt-2 text-sm font-medium text-[#52525B]">
          This route does not exist on NextRate AI. Jump back to the live
          500+ asset Converter to keep tracking markets.
        </p>

        <button
          type="button"
          onClick={onBackToConverter}
          className="neu-btn mt-6 inline-flex items-center gap-2 bg-[#0369A1] px-5 py-2.5 text-xs font-bold uppercase text-white"
        >
          <ArrowLeftRight className="h-4 w-4" />
          <span>Back to Converter</span>
        </button>
      </div>
    </div>
  );
}
