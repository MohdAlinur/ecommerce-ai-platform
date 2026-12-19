import {
  AnimatePresence,
  motion,
  MotionConfig,
  type Transition,
} from 'motion/react';
import { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import useMeasure from 'react-use-measure';
import { cn } from '@/lib/utils';

export interface Transaction {
  id: string;
  icon: React.ReactNode;
  name: string;
  category: string;
  amount: string;
  date: string;
  time: string;
  transactionId: string;
  paymentMethod: string;
  cardNumber: string;
  cardType: string;
}

const springConfig: Transition = {
  type: 'spring',
  bounce: 0,
  duration: 0.48,
};

const opacityConfig: Transition = {
  duration: 0.3,
  ease: [0.19, 1, 0.22, 1],
};

export function TransactionList({
  transactions,
  title = 'Recent transactions',
  onViewAll,
  className,
}: {
  transactions: Transaction[];
  title?: string;
  onViewAll?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const isOpen = open === null;
  const [ref, bounds] = useMeasure();

  const selected = transactions.find((t) => t.id === open) ?? null;

  return (
    <MotionConfig transition={springConfig}>
      <motion.div
        className={cn(
          'w-full overflow-hidden rounded-2xl border border-stone-border bg-surface shadow-xs',
          className,
        )}
        animate={{ height: bounds.height > 0 ? bounds.height : 'auto' }}
      >
        <div className="p-4" ref={ref}>
          <AnimatePresence mode="popLayout">
            {isOpen ? (
              <motion.div
                key="collapsed"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={opacityConfig}
                className="flex w-full flex-col gap-2.5"
              >
                <span className="text-sm font-semibold text-ink">
                  {title}
                </span>

                {transactions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    No transactions recorded yet.
                  </p>
                ) : (
                  transactions.map((item) => (
                    <TransactionItem
                      key={item.id}
                      data={item}
                      onClick={() => setOpen(item.id)}
                    />
                  ))
                )}

                {onViewAll && (
                  <button
                    type="button"
                    onClick={onViewAll}
                    className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border border-stone-border bg-stone-ground py-2 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
                  >
                    <span>All transactions</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </motion.div>
            ) : (
              selected && (
                <motion.div exit={{ opacity: 0 }}>
                  <TransactionItemExpanded
                    data={selected}
                    onClose={() => setOpen(null)}
                  />
                </motion.div>
              )
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </MotionConfig>
  );
}

function TransactionItem({
  data,
  onClick,
}: {
  data: Transaction;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-stone-ground"
      onClick={onClick}
    >
      <motion.div
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cobalt-tint text-cobalt"
        layoutId={`icon-${data.id}`}
      >
        <div className="flex items-center justify-center">{data.icon}</div>
      </motion.div>

      <div className="min-w-0 flex-1 text-xs">
        <motion.p
          className="truncate font-semibold text-ink"
          layoutId={`name-${data.id}`}
        >
          {data.name}
        </motion.p>
        <motion.p
          className="truncate text-ink-muted"
          layoutId={`category-${data.id}`}
        >
          {data.category}
        </motion.p>
      </div>

      <motion.p
        className="shrink-0 font-mono text-xs font-semibold text-ink tabular-nums"
        layoutId={`amount-${data.id}`}
      >
        {data.amount}
      </motion.p>
    </button>
  );
}

function TransactionItemExpanded({
  data,
  onClose,
}: {
  data: Transaction;
  onClose: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <motion.div
          className="flex size-10 items-center justify-center rounded-lg bg-cobalt-tint text-cobalt"
          layoutId={`icon-${data.id}`}
        >
          {data.icon}
        </motion.div>

        <button
          type="button"
          aria-label="Close transaction details"
          className="flex cursor-pointer items-center justify-center rounded-full bg-stone-raised p-2 text-ink-secondary transition-colors hover:text-ink"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <motion.p
            className="truncate font-semibold text-ink"
            layoutId={`name-${data.id}`}
          >
            {data.name}
          </motion.p>
          <motion.p
            className="text-xs text-ink-muted"
            layoutId={`category-${data.id}`}
          >
            {data.category}
          </motion.p>
        </div>

        <motion.p
          className="shrink-0 font-mono text-sm font-semibold text-ink tabular-nums"
          layoutId={`amount-${data.id}`}
        >
          {data.amount}
        </motion.p>
      </div>

      <motion.div
        className="flex flex-col gap-1.5 text-xs"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ ...opacityConfig, delay: 0.08 }}
      >
        <div className="border-t border-dashed border-stone-border" />
        <p className="font-mono text-ink-secondary">Ref: {data.transactionId}</p>
        <p className="text-ink-muted">
          {data.date} · {data.time}
        </p>
        <div className="border-t border-dashed border-stone-border" />
        <p className="text-ink-secondary">Paid via {data.paymentMethod}</p>
        {data.cardNumber && (
          <p className="font-mono text-ink-muted">
            XXXX {data.cardNumber}{' '}
            {data.cardType && (
              <span className="font-semibold text-ink uppercase">{data.cardType}</span>
            )}
          </p>
        )}
      </motion.div>
    </div>
  );
}
