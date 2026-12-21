import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, Calendar as CalendarIcon, CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName } from '../../lib/formatters';
import { EmptyState, LoadingState, NoticeBanner } from '../../components/ui/Badges';

const STATUS_BADGE = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Overdue: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function FollowUpsPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [filter, setFilter] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [note, setNote] = useState('');
  const [newStatus, setNewStatus] = useState('Completed');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/follow-ups');
      setItems(res.data.items);
      setCounts(res.data.counts);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const byDate = useMemo(() => {
    const map = {};
    items.forEach((f) => {
      if (f.due_date) {
        if (!map[f.due_date]) map[f.due_date] = [];
        map[f.due_date].push(f);
      }
    });
    return map;
  }, [items]);

  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [monthCursor]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const reminders = items.filter((f) => f.status !== 'Completed' && f.due_date && f.due_date <= todayIso);

  const visibleItems = items.filter((f) => {
    if (filter && f.status !== filter) return false;
    if (selectedDate && f.due_date !== selectedDate) return false;
    return true;
  });

  const saveUpdate = async (e) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      await api.patch(`/follow-ups/${editing.id}`, { status: newStatus, completion_note: note });
      setEditing(null);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Follow-ups &amp; Calendar</h1>
        <p className="text-xs text-slate-500">Next follow-up visits marked on calendar with automatic in-app reminders.</p>
      </div>

      {/* Live in-app reminder strip */}
      {reminders.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
          <BellRing className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <strong>{reminders.length} follow-up reminder(s)</strong> due today or overdue. Notifications are also shown in your top-right bell.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Interactive Calendar */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {monthCursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-slate-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d}>{d}</div>)}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, i) => {
              if (!cell) return <div key={`empty-${i}`} />;
              const entries = byDate[cell.iso] || [];
              const hasOverdue = entries.some((e) => e.status === 'Overdue');
              const hasPending = entries.some((e) => e.status === 'Pending' || e.status === 'In Progress');
              const isSelected = selectedDate === cell.iso;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  onClick={() => setSelectedDate(isSelected ? '' : cell.iso)}
                  className={`relative h-10 rounded-xl text-xs font-medium transition ${
                    isSelected
                      ? 'bg-brand-700 text-white font-bold'
                      : isToday
                        ? 'border border-emerald-500 bg-emerald-50 text-emerald-900 font-bold'
                        : entries.length > 0
                          ? 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                          : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cell.day}
                  {entries.length > 0 && (
                    <span
                      className={`absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
                        isSelected ? 'bg-white' : hasOverdue ? 'bg-rose-500' : hasPending ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" /> Overdue</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> Pending</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Completed</span>
            {selectedDate && (
              <button onClick={() => setSelectedDate('')} className="text-brand-700 font-semibold underline">
                Clear date
              </button>
            )}
          </div>
        </div>

        {/* RIGHT: Filter pills & Follow-up List */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['', 'Overdue', 'Pending', 'In Progress', 'Completed'].map((st) => (
              <button
                key={st || 'all'}
                onClick={() => setFilter(st)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  filter === st ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {st || 'All'} {st && counts[st] != null ? `(${counts[st]})` : ''}
              </button>
            ))}
          </div>

          {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

          {loading ? (
            <LoadingState label="Loading follow-ups..." />
          ) : visibleItems.length === 0 ? (
            <EmptyState
              icon={CalendarIcon}
              title={selectedDate ? `No follow-ups on ${selectedDate}` : 'No follow-ups match your filter'}
              description="Follow-ups are automatically scheduled on this calendar whenever a visit is submitted with an agreed next action and due date."
            />
          ) : (
            <div className="space-y-2.5">
              {visibleItems.map((f) => (
                <div key={f.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{displayOutletName(f.outlet_name)}</div>
                      <div className="text-[11px] text-slate-500">
                        {f.outlet_code} · {f.town} {f.visit_code ? `· ${f.visit_code}` : ''}
                      </div>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[f.status] || STATUS_BADGE.Pending}`}>
                      {f.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2 border border-slate-100">{f.agreed_action}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Due: <strong>{f.due_date || 'Not scheduled'}</strong></span>
                    <button
                      onClick={() => {
                        setEditing(f);
                        setNewStatus(f.status === 'Overdue' ? 'In Progress' : 'Completed');
                        setNote(f.completion_note || '');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Update
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center">
          <form onSubmit={saveUpdate} className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl shadow-xl space-y-3">
            <h2 className="text-base font-bold text-slate-900">Update Follow-up</h2>
            <p className="text-xs text-slate-500">{editing.outlet_code} — {editing.agreed_action}</p>
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="Overdue">Overdue</option>
            </select>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Completion note..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 py-2.5 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-brand-700 py-2.5 text-xs font-semibold text-white">{busy ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
