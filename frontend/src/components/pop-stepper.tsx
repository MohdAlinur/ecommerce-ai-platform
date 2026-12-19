'use client';

import { Minus, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useTheme } from '@/context/storeContexts';
import { cn } from '@/lib/utils';

export interface PopStepperProps {
  value?: number;
  initialValue?: number;
  onChange?: (next: number) => void;
  step?: number;
  min?: number;
  max?: number;
  fontClassName?: string;
  lightColors?: string[];
  darkColors?: string[];
  className?: string;
}

function createColorTimes(length: number) {
  if (length <= 2) return [0, 1];
  const startHold = 0.25;
  const endHold = 0.25;
  const usable = 1 - startHold - endHold;
  const middleCount = length - 2;
  return [
    0,
    ...Array.from(
      { length: middleCount },
      (_, i) => startHold + (usable * (i + 1)) / (middleCount + 1),
    ),
    1,
  ];
}

export default function PopStepper({
  value: controlledValue,
  initialValue = 1,
  onChange,
  step = 1,
  min = 1,
  max = 99,
  fontClassName = 'font-mono',
  lightColors = ['#111315', '#0064e0', '#15803d', '#111315'],
  darkColors = ['#f5f6f8', '#2694fe', '#4ade80', '#f5f6f8'],
  className,
}: PopStepperProps) {
  const [internalValue, setInternalValue] = useState(initialValue);
  const value = controlledValue ?? internalValue;
  const [direction, setDirection] = useState<1 | -1>(1);

  const { resolvedTheme } = useTheme();
  const colors = resolvedTheme === 'dark' ? darkColors : lightColors;

  const updateValue = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next));
    if (clamped === value) return;
    setDirection(clamped > value ? 1 : -1);
    if (controlledValue === undefined) {
      setInternalValue(clamped);
    }
    onChange?.(clamped);
  };

  const atMin = value <= min;
  const atMax = value >= max;

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border border-stone-border bg-surface p-1 transition-colors',
        className,
      )}
    >
      <motion.button
        type="button"
        aria-label="Decrease quantity"
        disabled={atMin}
        whileTap={atMin ? undefined : { scale: 1.1 }}
        transition={{ duration: 0.14 }}
        onClick={() => updateValue(value - step)}
        className="flex h-8 w-8 items-center justify-center rounded-md bg-stone-raised text-ink transition-colors hover:bg-stone-border disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="size-4" />
      </motion.button>

      <div className="inline-flex h-8 min-w-12 items-center justify-center overflow-hidden rounded-md px-2 text-ink">
        <motion.span
          key={value}
          initial={{ scale: 1, rotate: 0 }}
          animate={{
            scale: [1, 1.2, 1.2, 1],
            rotate: [0, direction > 0 ? -12 : 12, direction > 0 ? -12 : 12, 0],
            color: colors,
          }}
          transition={{
            scale: { duration: 0.32, times: [0, 0.4, 0.6, 1], ease: 'easeInOut' },
            rotate: { duration: 0.32, times: [0, 0.4, 0.6, 1], ease: 'easeInOut' },
            color: { duration: 0.3, times: createColorTimes(colors.length) },
          }}
          className={cn('text-sm font-semibold tabular-nums whitespace-nowrap', fontClassName)}
        >
          {value}
        </motion.span>
      </div>

      <motion.button
        type="button"
        aria-label="Increase quantity"
        disabled={atMax}
        whileTap={atMax ? undefined : { scale: 1.1 }}
        transition={{ duration: 0.14 }}
        onClick={() => updateValue(value + step)}
        className="flex h-8 w-8 items-center justify-center rounded-md bg-stone-raised text-ink transition-colors hover:bg-stone-border disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="size-4" />
      </motion.button>
    </div>
  );
}
