export const STATUS_STYLES = {
  ACTIVE: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    dot: '#10b981',
    hex: '#10b981',
  },
  DORMANT: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    dot: '#f59e0b',
    hex: '#f59e0b',
  },
  INACTIVE: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    dot: '#e11d48',
    hex: '#e11d48',
  },
  HOLD: {
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    dot: '#0284c7',
    hex: '#0284c7',
  },
  UNCLASSIFIED: {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-300',
    dot: '#64748b',
    hex: '#64748b',
  },
};

export const CALL_OUTCOMES = [
  { value: 'available', label: 'Available', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'not_available', label: 'Not available', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'not_reachable', label: 'Not reachable', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  { value: 'call_later', label: 'Call later', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'number_incorrect', label: 'Number incorrect', color: 'bg-rose-50 text-rose-700 border-rose-200' },
];

export function callOutcomeLabel(val) {
  return CALL_OUTCOMES.find((c) => c.value === val)?.label || val || 'Not called';
}

export function formatINR(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(value));
}

export function formatINRCompact(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`;
  return formatINR(n);
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function displayOutletName(name) {
  return name && name.trim() ? name : 'Unnamed outlet (missing in source)';
}

export function sanitizeTelHref(phone) {
  if (!phone) return null;
  const cleaned = String(phone).replace(/[^0-9+]/g, '');
  if (cleaned.length < 7) return null;
  return `tel:${cleaned}`;
}
