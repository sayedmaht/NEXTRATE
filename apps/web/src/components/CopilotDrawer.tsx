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
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 sm:items-stretch">
      <div
        data-lenis-prevent
        className="flex h-[84vh] w-full flex-col border-t-[3px] border-[#1A1A1A] bg-[#FFFDF7] p-5 shadow-[-6px_0_0_#1A1A1A] sm:h-full sm:max-w-md sm:border-l-[3px] sm:border-t-0"
      >
        <div className="flex items-center justify-between border-b-2 border-[#1A1A1A] pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FACC15] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>NextRate AI Copilot</span>
            </div>
            <p className="mt-1 text-xs font-bold text-[#52525B] tabular-nums">
              {symbol} ({timeframe}) • Spot {spotPrice.toLocaleString()}
              {fiatContext
                ? ` • 1 ${fiatContext.from} = ${fiatContext.rate.toFixed(4)} ${fiatContext.to}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="neu-btn bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#52525B]">
                Ask anything about the live ticker, FX rate, or computed RSI,
                MACD, SuperTrend & ATR indicators:
              </p>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void submitPrompt(s)}
                  className="neu-card-hover block w-full px-3 py-2.5 text-left text-xs font-bold text-[#1A1A1A]"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {messages.map((m, i) => (
            <div
              key={i}
              className={`border-2 border-[#1A1A1A] px-3.5 py-2.5 text-xs font-medium leading-relaxed shadow-[2px_2px_0_#1A1A1A] ${
                m.role === 'user'
                  ? 'ml-8 bg-[#DBEAFE] text-[#1A1A1A]'
                  : 'mr-4 bg-[#FFFFFF] text-[#1A1A1A]'
              }`}
            >
              {m.content}
            </div>
          ))}

          {loading && (
            <div className="mr-8 flex items-center gap-2 border-2 border-[#1A1A1A] bg-[#FFF8E7] px-3.5 py-2.5 text-xs font-bold text-[#1A1A1A]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B82F6]" />
              <span>Analyzing live telemetry…</span>
            </div>
          )}

          {error && (
            <p className="border-2 border-[#1A1A1A] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#BE123C]">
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
            className="neu-input flex-1 px-3.5 py-2.5 text-xs font-medium"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="neu-btn bg-[#3B82F6] p-2.5 text-white disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-2 text-[10px] font-medium text-[#52525B]">
          Informational & educational analysis only — not financial advice.
        </p>
      </div>
    </div>
  );
}
