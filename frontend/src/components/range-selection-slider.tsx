'use client';

import React, { type FC, useState, useRef, useCallback, useEffect } from 'react';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { cn } from '@/lib/utils';

interface DigitColumnProps {
  digit: number;
  height: number;
}

interface RollingNumberProps {
  value: number;
  prefix?: string;
}

interface RangeSliderProps {
  min: number;
  max: number;
  step?: number;
  value: [number, number];
  onChange: (value: [number, number]) => void;
}

export interface PriceRangeCardProps {
  defaultRange?: [number, number];
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  onApply?: (range: [number, number]) => void;
  onCancel?: (range: [number, number]) => void;
  className?: string;
}

type DragType = 'min' | 'max' | null;

const DigitColumn: FC<DigitColumnProps> = ({ digit, height }) => {
  return (
    <div
      className="relative overflow-hidden"
      style={{ height, width: '0.62em' }}
    >
      <motion.div
        animate={{ y: -digit * height }}
        transition={{ type: 'spring', stiffness: 160, damping: 24, mass: 0.6 }}
        className="absolute top-0 left-0 flex w-full flex-col items-center"
      >
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            style={{ height }}
            className="flex w-full items-center justify-center"
          >
            {i}
          </span>
        ))}
      </motion.div>
    </div>
  );
};

const RollingNumber: FC<RollingNumberProps> = ({ value, prefix = '' }) => {
  const formatted = prefix + Math.round(value).toLocaleString('en-US');
  const height = 22;

  return (
    <div className="flex h-[22px] items-center font-mono text-sm leading-none font-bold text-ink tabular-nums">
      {formatted.split('').map((char, index) => {
        const isNumber = !Number.isNaN(Number.parseInt(char, 10));
        if (!isNumber) {
          return (
            <span key={`${index}-${char}`} className="px-px">
              {char}
            </span>
          );
        }
        return <DigitColumn key={`${index}-d`} digit={Number(char)} height={height} />;
      })}
    </div>
  );
};

const RangeSlider: FC<RangeSliderProps> = ({
  min,
  max,
  step = 500,
  value,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<DragType>(null);
  const span = Math.max(max - min, 1);

  const percentFromValue = useCallback(
    (v: number) => Math.min(100, Math.max(0, ((v - min) / span) * 100)),
    [min, span],
  );

  const valueFromX = useCallback(
    (x: number) => {
      if (!trackRef.current) return min;
      const rect = trackRef.current.getBoundingClientRect();
      const percent = Math.min(1, Math.max(0, (x - rect.left) / rect.width));
      const raw = min + percent * span;
      return Math.round(raw / step) * step;
    },
    [min, span, step],
  );

  const minPercent = useMotionValue(percentFromValue(value[0]));
  const maxPercent = useMotionValue(percentFromValue(value[1]));

  useEffect(() => {
    minPercent.set(percentFromValue(value[0]));
    maxPercent.set(percentFromValue(value[1]));
  }, [value, percentFromValue, minPercent, maxPercent]);

  const rangeLeft = useTransform(minPercent, (v) => `${v}%`);
  const rangeWidth = useTransform([minPercent, maxPercent], (latest) => {
    const minV = Number(latest[0]);
    const maxV = Number(latest[1]);
    return `${Math.max(0, maxV - minV)}%`;
  });

  const thumbMinLeft = useTransform(minPercent, (v) => `calc(${v}% - 10px)`);
  const thumbMaxLeft = useTransform(maxPercent, (v) => `calc(${v}% - 10px)`);

  const handleMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const newValue = valueFromX(e.clientX);
    if (dragging.current === 'min') {
      const clamped = Math.min(newValue, value[1] - step);
      onChange([Math.max(min, clamped), value[1]]);
    } else {
      const clamped = Math.max(newValue, value[0] + step);
      onChange([value[0], Math.min(max, clamped)]);
    }
  };

  const stop = () => {
    dragging.current = null;
  };

  return (
    <div
      className="relative flex h-10 w-full touch-none items-center select-none"
      onPointerMove={handleMove}
      onPointerUp={stop}
      onPointerLeave={stop}
    >
      <div
        ref={trackRef}
        className="absolute h-1.5 w-full rounded-full bg-stone-raised"
      >
        <motion.div
          className="absolute h-full rounded-full bg-primary"
          style={{ left: rangeLeft, width: rangeWidth }}
        />
      </div>

      <motion.div
        role="slider"
        tabIndex={0}
        aria-label="Minimum price"
        aria-valuemin={min}
        aria-valuemax={value[1] - step}
        aria-valuenow={value[0]}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          dragging.current = 'min';
        }}
        className="absolute h-5 w-5 cursor-grab rounded-full border-[4px] border-primary bg-surface shadow-sm active:cursor-grabbing"
        style={{ left: thumbMinLeft }}
      />

      <motion.div
        role="slider"
        tabIndex={0}
        aria-label="Maximum price"
        aria-valuemin={value[0] + step}
        aria-valuemax={max}
        aria-valuenow={value[1]}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          dragging.current = 'max';
        }}
        className="absolute h-5 w-5 cursor-grab rounded-full border-[4px] border-primary bg-surface shadow-sm active:cursor-grabbing"
        style={{ left: thumbMaxLeft }}
      />
    </div>
  );
};

export const PriceRangeCard: FC<PriceRangeCardProps> = ({
  defaultRange = [0, 300000],
  min = 0,
  max = 300000,
  step = 1000,
  prefix = '৳',
  onApply,
  onCancel,
  className,
}) => {
  const [range, setRange] = useState<[number, number]>(defaultRange);
  const [minProp, maxProp] = defaultRange;

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRange([minProp, maxProp]));
    return () => cancelAnimationFrame(frame);
  }, [minProp, maxProp]);

  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-xl border border-stone-border bg-surface',
        className,
      )}
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Price range
          </h3>
          <span className="font-mono text-[11px] text-ink-muted">BDT</span>
        </div>

        <RangeSlider
          min={min}
          max={max}
          step={step}
          value={range}
          onChange={setRange}
        />

        <div className="grid grid-cols-2 gap-2">
          {(['From', 'To'] as const).map((label, i) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 rounded-lg border border-stone-border bg-stone-ground px-2.5 py-2"
            >
              <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                {label}
              </span>
              <RollingNumber value={range[i]} prefix={prefix} />
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2 border-t border-stone-border px-4 py-3">
        <button
          type="button"
          className="flex-1 rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover active:scale-98"
          onClick={() => onApply?.(range)}
        >
          Apply
        </button>

        <button
          type="button"
          onClick={() => {
            const reset: [number, number] = [min, max];
            setRange(reset);
            onCancel?.(reset);
          }}
          className="flex-1 rounded-lg border border-stone-border bg-surface py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-stone-raised hover:text-ink active:scale-98"
        >
          Reset
        </button>
      </div>
    </div>
  );
};
