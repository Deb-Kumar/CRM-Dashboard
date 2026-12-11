export function formatINR(minorUnits: number | undefined | null, currency = 'INR'): string {
  const val = typeof minorUnits === 'number' && Number.isFinite(minorUnits) ? minorUnits : 0;
  const major = val / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(major);
}

export function majorToMinor(majorInput: string | number): number {
  const num = typeof majorInput === 'number' ? majorInput : Number(majorInput);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function minorToMajor(minor: number | undefined | null): string {
  const val = typeof minor === 'number' && Number.isFinite(minor) ? minor : 0;
  return (val / 100).toFixed(2);
}

export function formatDate(dateStr?: string | Date | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit'
  });
}

export function formatDateTime(dateStr?: string | Date | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}
