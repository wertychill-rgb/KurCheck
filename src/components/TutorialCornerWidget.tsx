import { useState } from 'react';
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Minus } from 'lucide-react';
import { APP_LOGO_PATH } from '../utils/appearance';
import {
  TUTORIAL_STEPS,
  clampTutorialStepIndex,
  getTutorialProgressLabel,
} from '../utils/tutorialSteps';

export function TutorialCornerWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [chirpNonce, setChirpNonce] = useState(0);

  const safeIndex = clampTutorialStepIndex(stepIndex);
  const currentStep = TUTORIAL_STEPS[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === TUTORIAL_STEPS.length - 1;

  if (!isOpen) {
    return (
      <div className="fixed bottom-4 right-4 z-40">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open quick tutorial"
          data-testid="tutorial-reopen-btn"
          className="group flex items-center gap-2.5 pl-2 pr-4 py-1.5 text-sm font-semibold bg-[#09090D]/95 backdrop-blur-md text-white border border-white/75 rounded-2xl shadow-[0_14px_40px_rgba(0,0,0,0.88)] hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-all cursor-pointer"
        >
          <span className="w-7 h-7 rounded-xl overflow-hidden bg-white border border-white/90 shrink-0 group-hover:scale-105 transition-transform">
            <img
              src={APP_LOGO_PATH}
              alt="Pituh mascot"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </span>
          <span>Pituh Tutorial</span>
          <span className="font-mono-tabular text-xs text-neutral-400">
            {safeIndex + 1}/{TUTORIAL_STEPS.length}
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Quick Tutorial"
      data-testid="tutorial-corner-widget"
      className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] sm:w-[450px] md:w-[490px] max-h-[calc(100vh-5rem)] flex flex-col bg-[#08080C]/95 backdrop-blur-xl border border-white/80 rounded-2xl shadow-[0_24px_75px_rgba(0,0,0,0.92)] overflow-hidden text-white"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#0E0E14] border-b border-white/20 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-4 h-4 text-[var(--kur-accent)] shrink-0" aria-hidden="true" />
          <span className="font-display text-sm font-bold tracking-wide text-white truncate">
            KurCheck Guide
          </span>
          <span className="text-xs font-mono-tabular text-[var(--kur-accent)] shrink-0">
            {getTutorialProgressLabel(safeIndex)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Minimize tutorial"
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/10 rounded-lg border border-white/20 hover:border-white/40 transition-colors cursor-pointer shrink-0"
          title="Minimize tutorial"
        >
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Minimize</span>
        </button>
      </div>

      {/* Pituh Mascot Companion Banner */}
      <div className="px-4 py-3 bg-gradient-to-r from-[#140B06] via-[#0D0D12] to-[#0D0D12] border-b border-white/15 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setChirpNonce((n) => n + 1)}
          aria-label="Pet Pituh, KurCheck mascot"
          title="Pet Pituh"
          className={`relative w-12 h-12 rounded-xl overflow-hidden bg-white border-2 border-[var(--kur-accent)] shadow-[0_0_20px_rgba(255,107,0,0.35)] shrink-0 transition-transform duration-150 cursor-pointer hover:scale-105 active:scale-95 ${
            chirpNonce % 2 === 1 ? '-rotate-3' : 'rotate-0'
          }`}
        >
          <img
            src={APP_LOGO_PATH}
            alt="Pituh — KurCheck mascot"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-[var(--kur-accent)]">
            Pituh · KurCheck Mascot
          </div>
          <p className="text-xs text-neutral-200 leading-snug mt-0.5">
            “{currentStep.mascotLine}”
          </p>
        </div>
      </div>

      {/* Step Content */}
      <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
        <h3 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
          {currentStep.title}
        </h3>
        <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
          {currentStep.summary}
        </p>

        <ul className="space-y-2 pt-1">
          {currentStep.highlights.map((item) => (
            <li
              key={item}
              className="flex items-start gap-2.5 text-xs text-neutral-300 leading-relaxed"
            >
              <CheckCircle2
                className="w-3.5 h-3.5 text-[var(--kur-accent)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {currentStep.examples && currentStep.examples.length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            {currentStep.examples.map((ex) => (
              <div
                key={ex.label}
                className="px-2.5 py-2 bg-[#0D0D11] border border-white/20 rounded-lg min-w-0"
              >
                <div className="text-[11px] font-semibold text-neutral-400">{ex.label}</div>
                <div className="text-xs font-mono-tabular text-white truncate">{ex.value}</div>
              </div>
            ))}
          </div>
        )}

        <div className="px-3 py-2 bg-[#0D0D11] border border-[var(--kur-accent)]/40 rounded-lg text-xs text-[var(--kur-accent)] leading-relaxed">
          Tip: {currentStep.tip}
        </div>
      </div>

      {/* Footer Navigation */}
      <div className="px-4 py-3 border-t border-white/20 bg-[#050507] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5" role="group" aria-label="Tutorial steps">
          {TUTORIAL_STEPS.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Go to tutorial step ${idx + 1}`}
              aria-current={idx === safeIndex ? 'step' : undefined}
              className={`h-2.5 rounded-full transition-all cursor-pointer ${
                idx === safeIndex
                  ? 'w-6 bg-[var(--kur-accent)]'
                  : 'w-2.5 bg-white/30 hover:bg-white/60'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIndex((i) => clampTutorialStepIndex(i - 1))}
            aria-label="Previous tutorial step"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-white/35 text-neutral-200 rounded-lg hover:border-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setStepIndex(0);
              }}
              aria-label="Finish tutorial"
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold bg-[var(--kur-accent)] text-black rounded-lg hover:brightness-110 transition-all cursor-pointer"
            >
              <span>Got It</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => clampTutorialStepIndex(i + 1))}
              aria-label="Next tutorial step"
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold bg-white text-black rounded-lg hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
