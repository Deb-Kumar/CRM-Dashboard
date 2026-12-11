import React from 'react';
import { Loader2, Inbox, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, CardContent, Modal, cn } from '../ui/Primitives';
import type { PaginationMeta } from '../../types';

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'default'
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}) {
  const toneClasses = {
    default: 'text-[#08732F] bg-[#08732F]/10 dark:text-emerald-300 dark:bg-emerald-500/15',
    success: 'text-[#15803D] bg-[#15803D]/12 dark:text-emerald-300 dark:bg-emerald-500/15',
    warning: 'text-[#F58220] bg-[#F58220]/15 dark:text-amber-300 dark:bg-amber-500/15',
    danger: 'text-[#DC2626] bg-[#DC2626]/12 dark:text-red-300 dark:bg-red-500/15'
  };

  const accentBorder = {
    default: 'border-l-[#08732F]',
    success: 'border-l-[#15803D]',
    warning: 'border-l-[#F58220]',
    danger: 'border-l-[#DC2626]'
  };

  return (
    <Card className={cn('border-l-4 transition-shadow hover:shadow-md', accentBorder[tone])}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-muted-foreground">{title}</p>
            <p className="mt-1.5 truncate text-xl font-bold tracking-tight text-foreground tabular-nums">
              {value}
            </p>
            {subtitle && <p className="mt-1 truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {icon && <div className={cn('rounded-xl p-2.5 shrink-0', toneClasses[tone])}>{icon}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

export function StatusBadge({ status }: { status?: string | null }) {
  const s = (status || 'UNKNOWN').toUpperCase();
  let variant: 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline' =
    'secondary';

  if (
    ['ACTIVE', 'APPROVED', 'CONFIRMED', 'COMPLETED', 'PAID', 'POSTED', 'RECONCILED', 'MATCHED', 'ISSUED'].includes(s)
  ) {
    variant = 'success';
  } else if (
    ['REQUESTED', 'UNDER_REVIEW', 'PENDING', 'PROCESSING', 'IN_PROGRESS', 'PARTIALLY_PAID'].includes(s)
  ) {
    variant = 'warning';
  } else if (
    ['REJECTED', 'CANCELLED', 'FAILED', 'SUSPENDED', 'INACTIVE', 'LOCKED', 'REVERSED', 'DISCREPANCY', 'VOID'].includes(s)
  ) {
    variant = 'destructive';
  }

  return <Badge variant={variant}>{s.replace(/_/g, ' ')}</Badge>;
}

export function LoadingState({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-[#08732F]" />
      <p className="mt-2 text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  title = 'No records found',
  description = 'Try adjusting filters or create a new record.',
  action
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 py-12 text-center">
      <Inbox className="h-8 w-8 text-muted-foreground/60" />
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant={destructive ? 'destructive' : 'default'}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? 'Processing...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  isLoading,
  emptyTitle,
  emptyDescription,
  meta,
  onPageChange,
  keyExtractor
}: {
  columns: ColumnDef<T>[];
  data: T[];
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  keyExtractor: (row: T, index: number) => string;
}) {
  if (isLoading) return <LoadingState />;
  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-border/80 bg-card shadow-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-[#F6F8F5] dark:bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={cn('px-4 py-3.5 whitespace-nowrap', col.className)}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {data.map((row, idx) => (
              <tr key={keyExtractor(row, idx)} className="transition-colors hover:bg-[#F2F5F1]/60 dark:hover:bg-muted/30">
                {columns.map((col) => (
                  <td key={col.key} className={cn('px-4 py-3 align-middle', col.className)}>
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && meta.totalPages > 1 && onPageChange && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} total)
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1}
              onClick={() => onPageChange(meta.page - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page >= meta.totalPages}
              onClick={() => onPageChange(meta.page + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
