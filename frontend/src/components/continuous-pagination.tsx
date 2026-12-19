import { useId, useState, type FC, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTheme } from '@/context/storeContexts';
import { getPaginationWindow } from '@/utils/kokonutAdapters';
import { cn } from '@/lib/utils';

export interface ContinuousPaginationProps {
  totalPages?: number;
  defaultPage?: number;
  page?: number;
  onPageChange?: (page: number) => void;
  className?: string;
}

interface PageButtonProps {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  ariaLabel: string;
}

const PageButton: FC<PageButtonProps> = ({ children, onClick, disabled, ariaLabel }) => {
  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-border bg-surface text-ink-secondary shadow-xs transition-colors hover:border-stone-border-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      whileHover={disabled ? undefined : { scale: 1.04, y: -2 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 400, damping: 24 }}
    >
      {children}
    </motion.button>
  );
};

export const ContinuousPagination: FC<ContinuousPaginationProps> = ({
  totalPages = 5,
  defaultPage = 1,
  page: controlledPage,
  onPageChange,
  className,
}) => {
  const uid = useId();
  const [internalPage, setInternalPage] = useState<number>(defaultPage);
  const active = Math.min(Math.max(controlledPage ?? internalPage, 1), Math.max(totalPages, 1));
  const { isDark } = useTheme();

  const paginate = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === active) return;
    if (controlledPage === undefined) {
      setInternalPage(nextPage);
    }
    onPageChange?.(nextPage);
  };

  const windowTokens = getPaginationWindow(active, Math.max(totalPages, 1));

  return (
    <nav
      aria-label="Catalog pagination"
      className={cn('flex items-center justify-center gap-1.5 text-sm', className)}
    >
      <PageButton
        ariaLabel="Previous page"
        disabled={active <= 1}
        onClick={() => paginate(active - 1)}
      >
        <ChevronLeft className="h-4 w-4" />
      </PageButton>

      <div className="relative flex items-center gap-1.5">
        {windowTokens.map((token, idx) => {
          if (token === 'ellipsis') {
            return (
              <span
                key={`ellipsis-${idx}`}
                className="flex h-9 w-7 items-center justify-center font-mono text-xs text-ink-muted select-none"
              >
                …
              </span>
            );
          }

          const isActive = token === active;
          return (
            <motion.button
              type="button"
              key={token}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => paginate(token)}
              className={cn(
                'relative z-10 flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors duration-200',
                isActive
                  ? 'border-primary text-primary-foreground'
                  : 'border-stone-border bg-surface text-ink-secondary hover:border-stone-border-strong hover:text-ink',
              )}
              whileHover={
                !isActive
                  ? {
                      y: -2,
                      boxShadow: isDark
                        ? '0 6px 14px rgba(0,0,0,0.45)'
                        : '0 4px 10px rgba(0,0,0,0.08)',
                    }
                  : undefined
              }
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 280, damping: 20 }}
            >
              <AnimatePresence>
                {isActive && (
                  <motion.div
                    layoutId={`${uid}-active-bg`}
                    className="absolute inset-0 overflow-hidden rounded-[7px] bg-primary"
                    initial={{ scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24, mass: 0.8 }}
                  />
                )}
              </AnimatePresence>
              <span className="relative z-10 font-mono text-xs font-semibold">{token}</span>
            </motion.button>
          );
        })}
      </div>

      <PageButton
        ariaLabel="Next page"
        disabled={active >= totalPages}
        onClick={() => paginate(active + 1)}
      >
        <ChevronRight className="h-4 w-4" />
      </PageButton>
    </nav>
  );
};
