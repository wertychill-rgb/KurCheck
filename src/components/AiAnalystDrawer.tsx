import { useState } from 'react';
import { Loader2, Send, Sparkles, X } from 'lucide-react';
import type { AccountDossier, AiChatMessage } from '../types/account';
import { formatNumberCodedError } from '../utils/errorCodes';

interface AiAnalystDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  dossier: AccountDossier | null;
  messages: AiChatMessage[];
  isThinking: boolean;
  error: string | null;
  onSendPrompt: (prompt: string) => Promise<void>;
}

const QUICK_PROMPTS = [
  {
    label: 'Account Summary & Audit',
    prompt:
      'Give me a complete forensic explanation of this account: authenticity, ban risk, origin indicators, contacts, groups, and overall trustworthiness.',
  },
  {
    label: 'Origin, Contacts & Groups',
    prompt:
      'Summarize the country of origin evidence, extracted public contacts/links, and community/group memberships visible on this account.',
  },
  {
    label: 'Gifts & Rarity Value',
    prompt:
      'Evaluate this account’s OG rarity tier, creation-era value, gifts profile (TON Fragment / Discord decorations), badges, and top items.',
  },
  {
    label: 'Posts & Activity Check',
    prompt:
      'Analyze the recent public posts, live activity, playtime velocity, or bio claims for red flags or impersonation clues.',
  },
];

const PLATFORM_NAMES: Record<AccountDossier['platform'], string> = {
  steam: 'Steam',
  roblox: 'Roblox',
  telegram: 'Telegram',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function AiAnalystDrawer({
  isOpen,
  onClose,
  dossier,
  messages,
  isThinking,
  error,
  onSendPrompt,
}: AiAnalystDrawerProps) {
  const [input, setInput] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isThinking || !dossier) return;
    setInput('');
    await onSendPrompt(trimmed);
  };

  return (
    <aside
      aria-label="AI Analyst Drawer"
      className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/45 bg-[#070709]/85 flex flex-col max-h-[600px] lg:max-h-none"
    >
      {/* Drawer Header */}
      <div className="px-4 py-3.5 border-b border-white/25 flex items-center justify-between gap-3 bg-[#09090C]/90">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--kur-accent)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white truncate">
              KurCheck AI Analyst
            </h2>
            <p className="text-xs text-neutral-400 truncate">
              {dossier
                ? `Inspecting ${dossier.username} · ${PLATFORM_NAMES[dossier.platform]}`
                : 'Trust Only Them · No account loaded'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Analyst drawer"
          className="p-1.5 text-neutral-300 hover:text-white border border-white/30 hover:border-white rounded-lg transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="p-3.5 border-b border-white/20 bg-[#0A0A0E]">
        <div className="text-xs font-medium text-neutral-400 mb-2">Quick Forensic Prompts</div>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={isThinking || !dossier}
              onClick={() => onSendPrompt(qp.prompt)}
              className="px-2.5 py-2 text-left text-xs font-medium bg-[#0D0D11] text-neutral-200 border border-white/35 hover:border-[var(--kur-accent)] hover:text-white rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              {qp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Message Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-[260px]">
        {messages.length === 0 && (
          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl text-xs text-neutral-300 leading-relaxed">
            {dossier ? (
              <>
                Ask anything about{' '}
                <span className="font-semibold text-white">{dossier.displayName}</span>&apos;s
                verification, origin, contacts, gifts, posts, groups, or risk signals—or trigger a
                quick prompt above.
              </>
            ) : (
              'Inspect a Steam, Roblox, Telegram, Discord, Instagram, or Facebook account first to enable profile-grounded AI forensic analysis.'
            )}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`p-3.5 rounded-xl border text-xs leading-relaxed whitespace-pre-wrap ${
              msg.role === 'user'
                ? 'bg-[#15151C] border-white/50 text-white ml-6'
                : 'bg-[#0D0D11] border-white/30 text-neutral-200 mr-2'
            }`}
          >
            <div className="font-semibold text-[11px] text-neutral-400 mb-1">
              {msg.role === 'user' ? 'You' : 'KurCheck AI'}
            </div>
            {msg.content}
          </div>
        ))}

        {isThinking && (
          <div className="p-3.5 rounded-xl border border-white/30 bg-[#0D0D11] flex items-center gap-2 text-xs text-neutral-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--kur-accent)]" aria-hidden="true" />
            <span>Analyzing account telemetry...</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl border border-red-400/60 bg-red-950/30 text-xs text-red-300"
          >
            {formatNumberCodedError(error, 500)}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 border-t border-white/25 bg-[#09090C] flex items-center gap-2"
      >
        <label htmlFor="ai-analyst-input" className="sr-only">
          Ask KurCheck AI Analyst
        </label>
        <input
          id="ai-analyst-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!dossier || isThinking}
          placeholder={dossier ? 'Ask about this account...' : 'Inspect an account first...'}
          className="flex-1 px-3 py-2 text-xs bg-[#070709] text-white placeholder:text-neutral-500 border border-white/50 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isThinking || !dossier || !input.trim()}
          aria-label="Send message to AI Analyst"
          className="p-2 bg-[var(--kur-accent)] text-black border border-white rounded-lg hover:brightness-110 disabled:opacity-50 transition-all shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
