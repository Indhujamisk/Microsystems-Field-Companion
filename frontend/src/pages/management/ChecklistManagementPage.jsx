import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function ChecklistManagementPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [templates, setTemplates] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [draftQuestions, setDraftQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/checklists')
      .then((res) => {
        setTemplates(res.data.items);
        if (res.data.items.length > 0) {
          setActiveId(res.data.items[0].id);
          setDraftQuestions(res.data.items[0].questions.map((q) => ({ ...q, optionsText: (q.options || []).join('\n') })));
        }
      })
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const selectTemplate = (tpl) => {
    setActiveId(tpl.id);
    setDraftQuestions(tpl.questions.map((q) => ({ ...q, optionsText: (q.options || []).join('\n') })));
    setMsg('');
    setError('');
  };

  const updateQ = (order, field, val) => {
    setDraftQuestions((prev) => prev.map((q) => (q.question_order === order ? { ...q, [field]: val } : q)));
  };

  const handleSave = async () => {
    if (!isAdmin || !activeId) return;
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api.put(`/admin/checklists/${activeId}`, {
        questions: draftQuestions.map((q) => ({
          question_order: q.question_order,
          question_text: q.question_text,
          question_type: q.question_type,
          options:
            q.question_type === 'single_select' || q.question_type === 'multi_select'
              ? q.optionsText.split('\n').map((s) => s.trim()).filter(Boolean)
              : null,
          is_required: q.is_required,
        })),
      });
      setMsg('Checklist template updated successfully.');
      const res = await api.get('/admin/checklists');
      setTemplates(res.data.items);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading checklist templates..." />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Checklist Management</h1>
        <p className="text-xs text-slate-500">
          Tailored 5-question visit checklists per outlet type. {!isAdmin && '(Read-only for Manager role; sign in as Admin to edit.)'}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {templates.map((t) => (
          <button
            key={t.id}
            onClick={() => selectTemplate(t)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold ${
              activeId === t.id ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {t.outlet_type}
          </button>
        ))}
      </div>

      {msg && <NoticeBanner tone="emerald">{msg}</NoticeBanner>}
      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      <div className="space-y-3">
        {draftQuestions.map((q) => (
          <div key={q.question_order} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-700 uppercase">
                Question {q.question_order} · {q.question_type} {q.is_common ? '(Common)' : '(Editable by Outlet Type)'}
              </span>
            </div>
            <textarea
              rows={2}
              disabled={!isAdmin}
              value={q.question_text}
              onChange={(e) => updateQ(q.question_order, 'question_text', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
            {(q.question_type === 'single_select' || q.question_type === 'multi_select') && (
              <div>
                <label className="text-[10px] font-semibold uppercase text-slate-500">Options (one per line)</label>
                <textarea
                  rows={4}
                  disabled={!isAdmin}
                  value={q.optionsText}
                  onChange={(e) => updateQ(q.question_order, 'optionsText', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono disabled:bg-slate-50"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {isAdmin && (
        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving template...' : 'Save Checklist Template'}
        </button>
      )}
    </div>
  );
}
