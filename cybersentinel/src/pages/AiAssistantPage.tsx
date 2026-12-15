import { useState, type FormEvent } from 'react';
import { Bot, Send, AlertCircle, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api/client';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  retrievalTier?: string;
  citations?: string[];
  modelLabel?: string;
}

const SAMPLE_PROMPTS = [
  'Summarize FIR-1001 and its extracted indicators.',
  'Which FIRs contain the UPI ID merchant.payhelp@okaxis?',
  'Show evidence connected to FIR-1003.',
  'What are the pending investigation alerts?',
  'Summarize the relationship between FIR-1001 and FIR-1007.',
  'Find cases associated with phone number 9800001011.',
];

export function AiAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        retrieval_tier: string;
        citations: string[];
        provider?: string | null;
        model?: string | null;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ query: trimmed }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          retrievalTier: res.retrieval_tier,
          citations: res.citations,
          modelLabel: res.provider && res.model ? `${res.provider === 'groq' ? 'Groq' : 'Gemini'} · ${res.model}` : undefined,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          content: err instanceof Error ? err.message : 'Assistant request failed.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendQuery(input);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          AI Investigation Assistant (Gemini / Groq + 3-Tier RAG)
        </h2>
        <p className="text-sm text-slate-400">
          Query FIR dossiers, digital evidence transcripts, extracted entities, and pending alerts using grounded retrieval-augmented generation
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 flex items-start gap-3 text-xs text-slate-300">
        <ShieldAlert className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
        <p>
          <strong>Grounded RAG Guardrails:</strong> Answers rely strictly on retrieved SQLite case
          records (Tier 1 FIR Lookup, Tier 2 Entity/Alert Lookup, Tier 3 TF-IDF Cosine Similarity).
          Every factual claim is cited by FIR number. AI outputs assist investigators only and never
          establish legal culpability.
        </p>
      </div>

      {/* Suggested Investigation Queries */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-400">Sample Investigation Queries</p>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendQuery(prompt)}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300 transition-colors text-left"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Transcript */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-col min-h-[420px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[500px]">
          {messages.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
              <Bot className="h-8 w-8 text-emerald-400/80" />
              <p className="text-sm font-medium text-slate-200">
                Ask a grounded question about any FIR, entity, or alert
              </p>
              <p className="text-xs max-w-md">
                Try asking for a summary of FIR-1001, shared UPI IDs, or pending cross-case alerts.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-4 rounded-xl text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-emerald-500/12 border border-emerald-500/25 text-slate-100 ml-8'
                    : msg.role === 'error'
                      ? 'bg-red-500/10 border border-red-500/30 text-red-200 mr-8'
                      : 'bg-[#060B14] border border-slate-800 text-slate-200 mr-8'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-xs">
                  <span className="font-semibold text-slate-300">
                    {msg.role === 'user'
                      ? 'Investigator'
                      : msg.role === 'error'
                        ? 'System Notice'
                        : 'CyberSentinel AI Assistant'}
                  </span>
                  {msg.retrievalTier && (
                    <span className="font-mono text-[11px] text-cyan-400">
                      {msg.retrievalTier}
                      {msg.citations && msg.citations.length > 0
                        ? ` · Cited: ${msg.citations.join(', ')}`
                        : ''}
                      {msg.modelLabel ? ` · ${msg.modelLabel}` : ''}
                    </span>
                  )}
                </div>

                {msg.role === 'error' ? (
                  <div className="flex items-start gap-2 text-xs">
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                    <span>{msg.content}</span>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap text-sm">{msg.content}</div>
                )}
              </div>
            ))
          )}
          {loading && (
            <div className="p-4 rounded-xl bg-[#060B14] border border-slate-800 text-xs text-slate-400 mr-8">
              Retrieving database records and synthesizing grounded response...
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-800/80 flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about FIR-1001, a phone number, UPI ID, or pending alerts..."
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
}
