import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FaCopy } from 'react-icons/fa';
import { BsEyeFill } from 'react-icons/bs';
import { FaCheck } from 'react-icons/fa6';
import { maskRevealTokens } from '@/utils/kokonutAdapters';
import { cn } from '@/lib/utils';

export type RevealAndCopyProps = {
  cardNumber: string;
  hiddenIndexes?: number[];
  revealDuration?: number;
  copiedDuration?: number;
  className?: string;
};

export const RevealAndCopy = ({
  cardNumber,
  hiddenIndexes,
  revealDuration = 3500,
  copiedDuration = 1200,
  className,
}: RevealAndCopyProps) => {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasSpaces = cardNumber.includes(' ');
  const tokenInfo = hasSpaces
    ? { tokens: cardNumber.split(' '), hiddenIndexes: hiddenIndexes ?? [1, 2] }
    : maskRevealTokens(cardNumber);
  const parts = tokenInfo.tokens;
  const maskedSet = hiddenIndexes ?? tokenInfo.hiddenIndexes;

  const resetAll = useCallback(() => {
    setRevealed(false);
    setCopied(false);
  }, []);

  useEffect(() => {
    if (!revealed || copied) return;
    const timer = setTimeout(() => {
      resetAll();
    }, revealDuration);
    return () => clearTimeout(timer);
  }, [revealed, copied, revealDuration, resetAll]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      resetAll();
    }, copiedDuration);
    return () => clearTimeout(timer);
  }, [copied, copiedDuration, resetAll]);

  const handleCopy = async () => {
    if (copied) return;
    try {
      await navigator.clipboard.writeText(cardNumber);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={cn('inline-flex w-full max-w-sm items-center', className)}>
      <div className="flex h-11 w-full items-center rounded-xl border border-stone-border bg-surface px-3 shadow-xs transition-colors">
        <div className="relative flex flex-1 items-center gap-1.5 overflow-hidden font-mono text-xs tracking-wider">
          <AnimatePresence>
            {revealed && (
              <motion.div
                key="shine"
                initial={{ left: '-60%' }}
                animate={{ left: '160%' }}
                transition={{ delay: 0.25, duration: 0.85, ease: 'linear' }}
                className="pointer-events-none absolute inset-y-0 z-20 w-[60%] mix-blend-overlay dark:mix-blend-screen"
                style={{
                  transform: 'skewX(-20deg)',
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.15) 20%, rgba(255,255,255,0.8) 50%, rgba(255,255,255,0.15) 80%, transparent 100%)',
                  filter: 'blur(4px)',
                }}
              />
            )}
          </AnimatePresence>

          {parts.map((part, idx) => {
            const isMasked = !revealed && maskedSet.includes(idx);
            const display = isMasked ? '•'.repeat(Math.min(Math.max(part.length, 4), 6)) : part;
            return (
              <span key={`${idx}-${part}`} className="inline-flex items-center font-semibold text-ink tabular-nums">
                {!hasSpaces && idx > 0 && cardNumber.includes('-') ? (
                  <span className="mr-1.5 text-ink-muted">-</span>
                ) : null}
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={display}
                    initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
                    transition={{ duration: 0.18 }}
                  >
                    {display}
                  </motion.span>
                </AnimatePresence>
              </span>
            );
          })}
        </div>

        <div className="relative ml-2 h-8 w-8 shrink-0">
          <AnimatePresence mode="popLayout" initial={false}>
            {!revealed ? (
              <motion.button
                type="button"
                aria-label="Reveal reference ID"
                key="eye"
                onClick={() => setRevealed(true)}
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.85, opacity: 0 }}
                className="flex h-full w-full items-center justify-center rounded-lg bg-cobalt-tint text-cobalt transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                <BsEyeFill size={14} />
              </motion.button>
            ) : (
              <motion.button
                type="button"
                aria-label={copied ? 'Copied' : 'Copy reference ID'}
                key="copy"
                onClick={handleCopy}
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.85, opacity: 0 }}
                className={cn(
                  'relative flex h-full w-full items-center justify-center rounded-lg transition-colors duration-200',
                  copied
                    ? 'bg-[#15803d] text-white'
                    : 'bg-positive-tint text-positive',
                )}
              >
                {!copied && (
                  <svg
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox="0 0 32 32"
                  >
                    <motion.rect
                      x="1"
                      y="1"
                      width="30"
                      height="30"
                      rx="7"
                      ry="7"
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeDasharray="120"
                      initial={{ strokeDashoffset: 120 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: revealDuration / 1000, ease: 'linear' }}
                    />
                  </svg>
                )}
                {copied ? <FaCheck size={13} /> : <FaCopy size={13} />}
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
