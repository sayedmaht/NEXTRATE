import { useState, type FormEvent } from 'react';
import type {
  ChatMessage,
  QuantTelemetry,
  Timeframe,
} from '@nextrate/shared';
import { Loader2, Send, Sparkles, X } from 'lucide-react';
import { sendCopilotChat } from '../lib/apiClient';

interface CopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  symbol: string;
  timeframe: Timeframe;
  spotPrice: number;
  change24hPercent?: number;
  fiatContext?: { from: string; to: string; rate: number };
  telemetry: QuantTelemetry | null;
  accessToken: string | null;
}

const SUGGESTIONS = [
  'Explain what the current RSI and Bollinger squeeze mean.',
  'Is this conversion timing favorable or stretched right now?',
  'What key support and resistance levels matter here?',
];

export function CopilotDrawer({
  open,
  onClose,
  symbol,
  timeframe,
  spotPrice,
  change24hPercent,
  fiatContext,
  telemetry,
  accessToken,
}: CopilotDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const submitPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content: trimmed },
    ];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await sendCopilotChat(
        {
          symbol,
          timeframe,
          spotPrice: spotPrice > 0 ? spotPrice : 1,
          change24hPercent,
          fiatContext,
          telemetry,
          messages: nextMessages,
        },
        accessToken,
      );
      setMessages([...nextMessages, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copilot request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt(input);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/70 backdrop-blur-sm sm:items-stretch">
      <div
        data-lenis-prevent
        className="glass-card-elevated flex h-[82vh] w-full flex-col rounded-t-3xl p-5 sm:h-full sm:max-w-md sm:rounded-l-3xl sm:rounded-tr-none"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-sky-400">
              <Sparkles className="h-4 w-4" />
              <span className="text-[11px] font-bold uppercase tracking-wider">
                Telemetry-Grounded Copilot
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {symbol} ({timeframe}) • Spot {spotPrice.toLocaleString()}
              {fiatContext
                ? ` • 1 ${fiatContext.from} = ${fiatContext.rate.toFixed(4)} ${fiatContext.to}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="my-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Ask anything about the live ticker, FX rate, or computed RSI,
                MACD, SuperTrend & ATR indicators:
              </p>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void submitPrompt(s)}
                  className="block w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-xs text-slate-200 transition hover:border-sky-400/30 hover:bg-sky-500/10"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-sky-500/20 text-sky-100'
                  : 'mr-4 border border-white/10 bg-white/5 text-slate-200'
              }`}
            >
              {m.content}
            </div>
          ))}

          {loading && (
            <div className="mr-8 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>Analyzing live telemetry…</span>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${symbol} or FX timing…`}
            className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-xl bg-sky-500 p-2.5 text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-2 text-[10px] text-slate-500">
          Informational & educational analysis only — not financial advice.
        </p>
      </div>
    </div>
  );
}
