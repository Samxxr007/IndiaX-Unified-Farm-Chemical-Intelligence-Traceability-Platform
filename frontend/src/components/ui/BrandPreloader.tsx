import React, { useEffect, useState } from 'react';
import { FlaskConical, QrCode, ShieldCheck, Sprout } from 'lucide-react';
import './preloader.css';

interface BrandPreloaderProps {
  /** Minimum display duration in milliseconds (default 4600ms). */
  minDurationMs?: number;
  /** Called once the exit animation has completed and overlay can unmount. */
  onDone: () => void;
}

const STAGES = [
  { at: 0, label: 'Initializing farm & livestock ledger' },
  { at: 26, label: 'Verifying residue limit schemas' },
  { at: 54, label: 'Syncing laboratory evidence channels' },
  { at: 80, label: 'Preparing batch traceability passport' },
  { at: 96, label: 'Workspace ready' },
];

const CHAIN = [
  { label: 'Farm', threshold: 12, Icon: Sprout },
  { label: 'Lab', threshold: 38, Icon: FlaskConical },
  { label: 'Review', threshold: 64, Icon: ShieldCheck },
  { label: 'QR', threshold: 84, Icon: QrCode },
];

export const BrandPreloader: React.FC<BrandPreloaderProps> = ({
  minDurationMs = 4600,
  onDone,
}) => {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;
    let exitTimer: number | undefined;
    let finished = false;

    const triggerExit = () => {
      if (finished) return;
      finished = true;
      setProgress(100);
      setExiting(true);
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      exitTimer = window.setTimeout(onDone, reduced ? 260 : 700);
    };

    const tick = (now: number) => {
      const elapsed = now - start;
      const ratio = Math.min(1, elapsed / minDurationMs);
      // Smooth eased progress curve so it feels alive across the full 4.6s
      const eased =
        ratio < 0.7
          ? (ratio / 0.7) * 76
          : 76 + ((ratio - 0.7) / 0.3) * 24;
      setProgress(Math.min(100, eased));

      if (ratio >= 1) {
        triggerExit();
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (exitTimer) window.clearTimeout(exitTimer);
    };
  }, [minDurationMs, onDone]);

  const handleSkip = () => {
    if (exiting) return;
    setProgress(100);
    setExiting(true);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(onDone, reduced ? 200 : 620);
  };

  const activeStage =
    [...STAGES].reverse().find((s) => progress >= s.at)?.label ?? STAGES[0].label;

  return (
    <div
      className="ix-preloader"
      data-exiting={exiting ? 'true' : 'false'}
      role="status"
      aria-live="polite"
      aria-label={`Loading IndiaX: ${Math.round(progress)}%`}
    >
      {/* Geometric topographic rings */}
      <div className="ix-preloader-rings" aria-hidden="true">
        <svg viewBox="0 0 600 600">
          <circle className="ix-ring ix-ring-pulse" cx="300" cy="300" r="145" />
          <circle
            className="ix-ring ix-ring-dashed ix-ring-spin-slow"
            cx="300"
            cy="300"
            r="205"
          />
          <circle
            className="ix-ring ix-ring-spin-reverse"
            cx="300"
            cy="300"
            r="268"
            strokeDasharray="160 110 80 140"
          />
        </svg>
      </div>

      {/* Main brand stage */}
      <div className="ix-preloader-stage">
        <div className="ix-emblem-wrap" aria-hidden="true">
          <div className="ix-emblem-halo" />
          <svg className="ix-emblem" viewBox="0 0 64 64">
            {/* Layered hexagonal leaf-shield representing unified farm evidence */}
            <path
              className="ix-emblem-path"
              d="M32 6 L54 19 V43 L32 58 L10 43 V19 Z"
            />
            {/* Inner rising sprout & verification check geometry */}
            <path
              className="ix-emblem-accent"
              d="M32 45 V22 M22 31 C22 25 27 22 32 22 C37 22 42 25 42 31 M22 31 C22 37 27 39 32 39 C37 39 42 37 42 31"
            />
            <circle className="ix-emblem-node" cx="32" cy="14" r="2.6" />
            <circle className="ix-emblem-node" cx="32" cy="50" r="2.6" />
          </svg>
        </div>

        <h1 className="ix-preloader-wordmark">IndiaX</h1>
        <p className="ix-preloader-sub">
          Unified Farm Chemical Intelligence &amp; Traceability Platform
        </p>

        {/* 4-step operational chain */}
        <div className="ix-preloader-chain" aria-hidden="true">
          {CHAIN.map(({ label, threshold, Icon }) => (
            <div
              key={label}
              className="ix-chain-step"
              data-active={progress >= threshold ? 'true' : 'false'}
            >
              <span className="ix-chain-dot">
                <Icon size={13} strokeWidth={2.2} />
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* Progress track */}
        <div className="ix-preloader-progress-wrap">
          <div className="ix-preloader-track" aria-hidden="true">
            <div
              className="ix-preloader-fill"
              style={{ transform: `scaleX(${Math.max(0.02, progress / 100)})` }}
            />
          </div>
          <div className="ix-preloader-meta">
            <span>{activeStage}</span>
            <span className="ix-preloader-pct">{Math.round(progress)}%</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        className="ix-preloader-skip"
        onClick={handleSkip}
      >
        Skip intro
      </button>
    </div>
  );
};
