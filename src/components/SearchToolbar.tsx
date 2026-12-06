import { useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { Platform } from '../types/account';
import { formatNumberCodedError } from '../utils/errorCodes';

interface SearchToolbarProps {
  selectedPlatform: Platform | 'auto';
  onChangePlatform: (platform: Platform | 'auto') => void;
  onSearch: (query: string, platform: Platform | 'auto') => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  onClearError: () => void;
}

export function SearchToolbar({
  selectedPlatform,
  onChangePlatform,
  onSearch,
  isLoading,
  errorMessage,
  onClearError,
}: SearchToolbarProps) {
  const [query, setQuery] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setValidationError('Error 400');
      return;
    }
    setValidationError(null);
    onClearError();
    await onSearch(trimmed, selectedPlatform);
  };

  const placeholderText =
    selectedPlatform === 'telegram'
      ? 'Enter Telegram username (@durov) or t.me/username link...'
      : selectedPlatform === 'discord'
        ? 'Enter Discord username (b1nzy.), @handle, or 17-20 digit User ID...'
        : selectedPlatform === 'instagram'
          ? 'Enter Instagram handle (@cristiano) or instagram.com/username URL...'
          : selectedPlatform === 'facebook'
            ? 'Enter Facebook slug (zuck), numeric ID, or facebook.com profile URL...'
            : selectedPlatform === 'roblox'
              ? 'Enter Roblox username, numeric ID, or profile URL...'
              : selectedPlatform === 'steam'
                ? 'Enter SteamID64, Vanity handle, or steamcommunity.com URL...'
                : 'Search Steam, Roblox, Telegram, Discord, Instagram, or Facebook handle / URL...';

  const displayedError = validationError || errorMessage;

  const platformButtons: Array<{ id: Platform | 'auto'; label: string }> = [
    { id: 'auto', label: 'Auto Detect' },
    { id: 'steam', label: 'Steam' },
    { id: 'roblox', label: 'Roblox' },
    { id: 'telegram', label: 'Telegram' },
    { id: 'discord', label: 'Discord' },
    { id: 'instagram', label: 'Instagram' },
    { id: 'facebook', label: 'Facebook' },
  ];

  return (
    <section
      aria-label="Account Lookup"
      className="px-4 sm:px-6 py-4 border-b border-white/25 bg-[#09090C]/80"
    >
      <form onSubmit={handleSubmit} className="flex flex-col xl:flex-row xl:items-center gap-3">
        {/* Platform Selector */}
        <div
          className="flex flex-wrap items-center border border-white/50 rounded-lg p-1 bg-[#070709] shrink-0 self-start xl:self-auto"
          role="group"
          aria-label="Target platform"
        >
          {platformButtons.map((plat) => (
            <button
              key={plat.id}
              type="button"
              onClick={() => onChangePlatform(plat.id)}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPlatform === plat.id
                  ? 'bg-white text-black'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              {plat.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative flex-1 min-w-0">
          <label htmlFor="kurcheck-search-input" className="sr-only">
            Steam, Roblox, Telegram, Discord, Instagram, or Facebook username, ID, or profile URL
          </label>
          <Search
            className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="kurcheck-search-input"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (validationError) setValidationError(null);
              if (errorMessage) onClearError();
            }}
            placeholder={placeholderText}
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#070709] text-white placeholder:text-neutral-500 border border-white/60 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] focus:ring-1 focus:ring-[var(--kur-accent)] transition-colors"
          />
        </div>

        {/* Submit CTA */}
        <button
          type="submit"
          disabled={isLoading}
          className="px-5 py-2.5 text-sm font-semibold bg-[var(--kur-accent)] text-black border border-white rounded-lg hover:brightness-110 disabled:opacity-60 transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-2 cursor-pointer"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Scanning...</span>
            </>
          ) : (
            <span>Inspect Account</span>
          )}
        </button>
      </form>

      {displayedError && (
        <p role="alert" className="mt-2.5 text-xs font-medium text-red-400">
          {formatNumberCodedError(displayedError, 400)}
        </p>
      )}
    </section>
  );
}
