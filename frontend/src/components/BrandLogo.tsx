import React from 'react';
import { cn } from '@/lib/utils';

export interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTag?: boolean;
  onDark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 'w-7 h-7', title: 'text-[15px] sm:text-[16px]', tag: 'text-[10px]' },
  md: { icon: 'w-8 h-8 sm:w-9 sm:h-9', title: 'text-[16px] sm:text-[17px]', tag: 'text-[11px]' },
  lg: { icon: 'w-10 h-10', title: 'text-lg', tag: 'text-xs' },
} as const;

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTag = false,
  onDark = false,
  subtitle,
  className,
}) => {
  const s = SIZE_MAP[size];

  return (
    <span className={cn('inline-flex items-center gap-2 shrink-0 select-none', className)}>
      <span
        className={cn(
          s.icon,
          'rounded-[8px] flex items-center justify-center overflow-hidden shrink-0 p-0.5 border transition-colors',
          onDark
            ? 'bg-white/95 border-white/20'
            : 'bg-white border-stone-border dark:bg-white/95 dark:border-white/15'
        )}
      >
        <img
          src="/assets/auratech-logo-mark.png"
          alt="AuraTech"
          className="w-full h-full object-contain"
        />
      </span>
      <span className="flex flex-col leading-none">
        <span className="inline-flex items-baseline gap-1.5">
          <span
            className={cn(
              s.title,
              'font-semibold tracking-[-0.025em]',
              onDark ? 'text-white dark:text-ink' : 'text-ink'
            )}
          >
            Aura
            <span className={onDark ? 'text-[#38bdf8]' : 'text-[#007494] dark:text-[#38bdf8]'}>
              Tech
            </span>
          </span>
          {showTag && (
            <span className={cn(s.tag, 'font-mono hidden sm:inline', onDark ? 'text-[#60a5fa]' : 'text-cobalt')}>
              BD
            </span>
          )}
        </span>
        {subtitle && (
          <span
            className={cn(
              'text-[11px] mt-0.5',
              onDark ? 'text-white/55 dark:text-ink-muted' : 'text-ink-muted'
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
};

export default BrandLogo;
