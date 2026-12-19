'use client';

import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, type FC } from 'react';
import { cn } from '@/lib/utils';

export interface LabeledProgressIndicatorProps {
  labels: string[];
  progress?: string;
  intervalMs?: number;
  className?: string;
}

export const LabeledProgressIndicator: FC<LabeledProgressIndicatorProps> = ({
  labels,
  progress = '60%',
  intervalMs = 1800,
  className,
}) => {
  const safeLabels = labels.length > 0 ? labels : ['Loading...'];
  const [labelIndex, setLabelIndex] = useState(0);

  useEffect(() => {
    if (safeLabels.length <= 1) return;
    const interval = setInterval(() => {
      setLabelIndex((prev) => (prev + 1) % safeLabels.length);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [safeLabels.length, intervalMs]);

  const currentLabel = safeLabels[labelIndex % safeLabels.length];

  return (
    <div className={cn('flex w-full max-w-[320px] flex-col items-center gap-3', className)}>
      <div className="relative flex h-6 w-full items-center justify-center perspective-[800px] transform-3d">
        <AnimatePresence mode="popLayout">
          <motion.span
            key={currentLabel}
            initial={{
              opacity: 0,
              y: 6,
              filter: 'blur(3px)',
              rotateX: -45,
            }}
            animate={{
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              rotateX: 0,
            }}
            exit={{
              opacity: 0,
              filter: 'blur(3px)',
              rotateX: 60,
            }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 34,
            }}
            className="origin-bottom flex w-full items-center justify-center text-sm font-medium text-ink-secondary will-change-transform transform-3d"
          >
            {currentLabel}
          </motion.span>
        </AnimatePresence>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full border border-stone-border bg-stone-raised shadow-inner">
        <motion.div
          initial={{ width: '0%' }}
          animate={{ width: progress }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="relative h-full overflow-hidden rounded-full bg-primary"
        >
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '200%' }}
            transition={{
              duration: intervalMs / 1000,
              repeat: Infinity,
              ease: 'linear',
            }}
            className="absolute inset-y-0 w-full bg-linear-to-r from-transparent via-white/35 to-transparent"
          />
        </motion.div>
      </div>
    </div>
  );
};
