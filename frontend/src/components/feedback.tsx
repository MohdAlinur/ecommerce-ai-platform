import React, { useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { X } from 'lucide-react';
import { Navigation03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  FaRegThumbsUp,
  FaThumbsUp,
  FaRegThumbsDown,
  FaThumbsDown,
} from 'react-icons/fa6';
import { cn } from '@/lib/utils';

export interface FeedbackComponentProps {
  title?: string;
  storageKey?: string;
  onSubmit?: (data: { rating: 'up' | 'down'; feedback: string }) => void;
  className?: string;
}

const SPRING_CONFIG = {
  ease: 'easeInOut' as const,
  duration: 0.28,
};

export const FeedbackComponent: React.FC<FeedbackComponentProps> = ({
  title = 'Share feedback',
  storageKey = 'auratech_feedback',
  onSubmit,
  className,
}) => {
  const uid = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [activeRating, setActiveRating] = useState<'up' | 'down' | null>(null);
  const [animatingIcon, setAnimatingIcon] = useState<'up' | 'down' | null>(null);
  const [feedback, setFeedback] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedNote, setSubmittedNote] = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, []);

  const schedule = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const handleOpen = (type: 'up' | 'down') => {
    if (animatingIcon) return;
    setSubmittedNote(false);
    setActiveRating(type);
    setAnimatingIcon(type);
    schedule(() => {
      setIsOpen(true);
      setAnimatingIcon(null);
    }, 320);
  };

  const handleClose = () => {
    setIsOpen(false);
    schedule(() => {
      setActiveRating(null);
      setFeedback('');
    }, 280);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRating) return;
    setIsSubmitting(true);
    schedule(() => {
      try {
        const entry = {
          rating: activeRating,
          feedback: feedback.trim(),
          submittedAt: new Date().toISOString(),
        };
        const existingRaw = localStorage.getItem(storageKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const list = Array.isArray(existing) ? existing.slice(-9) : [];
        list.push(entry);
        localStorage.setItem(storageKey, JSON.stringify(list));
      } catch {
        // Ignore storage quota errors
      }
      onSubmit?.({ rating: activeRating, feedback });
      setIsSubmitting(false);
      setSubmittedNote(true);
      handleClose();
    }, 450);
  };

  return (
    <div className={cn('relative flex flex-col items-start gap-2', className)}>
      <LayoutGroup id={`${uid}-feedback-group`}>
        <AnimatePresence mode="popLayout">
          {!isOpen ? (
            <motion.div
              key="initial-buttons"
              className="flex items-center gap-2.5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
            >
              {(['up', 'down'] as const).map((type) => (
                <motion.button
                  key={type}
                  type="button"
                  aria-label={type === 'up' ? 'Thumbs up feedback' : 'Thumbs down feedback'}
                  layoutId={
                    activeRating === type ? `${uid}-feedback-card` : `${uid}-btn-${type}`
                  }
                  onClick={() => handleOpen(type)}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_CONFIG}
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-stone-border bg-surface text-ink shadow-xs transition-colors hover:border-cobalt hover:text-cobalt"
                >
                  <motion.div
                    className="relative z-10"
                    animate={
                      animatingIcon === type
                        ? {
                            scale: [1, 1.35, 1],
                            rotate: [0, type === 'up' ? -20 : 20, 0],
                          }
                        : { scale: 1, rotate: 0 }
                    }
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                  >
                    {type === 'up' ? (
                      activeRating === 'up' ? (
                        <FaThumbsUp className="h-4 w-4 text-cobalt" />
                      ) : (
                        <FaRegThumbsUp className="h-4 w-4" />
                      )
                    ) : activeRating === 'down' ? (
                      <FaThumbsDown className="h-4 w-4 text-negative" />
                    ) : (
                      <FaRegThumbsDown className="h-4 w-4" />
                    )}
                  </motion.div>
                </motion.button>
              ))}
              {submittedNote && (
                <span className="text-xs font-medium text-positive">
                  Thanks — noted.
                </span>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="modal"
              layoutId={`${uid}-feedback-card`}
              className="relative z-30 w-full max-w-sm overflow-hidden rounded-2xl border border-stone-border bg-surface p-5 shadow-lg"
              transition={SPRING_CONFIG}
            >
              <button
                type="button"
                aria-label="Close feedback"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClose();
                }}
                className="absolute top-3.5 right-3.5 rounded-full bg-stone-raised p-1.5 text-ink-muted transition-colors hover:text-ink"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>

              <div className="relative pt-1">
                <h3 className="mb-1 pr-8 text-base font-semibold text-ink">
                  {title}
                </h3>
                <p className="mb-3.5 pr-6 text-xs text-ink-secondary">
                  {activeRating === 'up'
                    ? 'What worked well for you?'
                    : 'What can we improve?'}
                </p>

                <form onSubmit={handleSubmit} className="space-y-3">
                  <textarea
                    autoFocus
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Type your note (optional)"
                    className="h-24 w-full resize-none rounded-xl border border-stone-border bg-stone-ground p-3 text-xs text-ink outline-none transition-colors focus:border-cobalt"
                  />

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
                  >
                    <HugeiconsIcon
                      icon={Navigation03Icon}
                      size={15}
                      className="fill-current"
                    />
                    <span>{isSubmitting ? 'Sending...' : 'Send feedback'}</span>
                  </button>
                </form>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  );
};
