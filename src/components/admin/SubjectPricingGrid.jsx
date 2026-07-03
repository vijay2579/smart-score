import { useMemo, useState } from "react";
import { formatValidity } from "../../utils/pricing";
import { formatCurrency } from "../../utils/currency";
import { BADGE, BADGE_VARIANTS, BTN_PRIMARY, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";

const DEFAULT_VALIDITY_DAYS = 180;

function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function DocumentIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}

// One subject's editable pricing card — a flat amount for the whole
// subject (regardless of how many papers it has) plus how many days
// a purchase of it stays valid. There's no per-subject discount here
// — the multi-subject discount (see DiscountTiersCard) only ever
// applies at checkout, based on how many different subjects a student
// buys together, so it's never stored on a subject itself.
function SubjectCard({ subject, currency, onSave, isSaving }) {
  const [edits, setEdits] = useState({});
  const saved = subject.pricing;

  const amount = edits.amount ?? (saved ? String(saved.base_amount) : "");
  const days = edits.days ?? String(saved?.validity_days ?? DEFAULT_VALIDITY_DAYS);

  const isDirty = Object.keys(edits).length > 0;
  const isValid = amount !== "" && !Number.isNaN(Number(amount)) && Number(amount) > 0 && days !== "" && Number(days) > 0;

  function setField(field, value) {
    setEdits((cur) => ({ ...cur, [field]: value }));
  }

  function handleSave() {
    if (!isValid) return;
    onSave({ subjectId: subject.id, baseAmount: Number(amount), validityDays: Number(days), currency });
    setEdits({});
  }

  const accent = isDirty ? "border-l-amber-400" : saved ? "border-l-emerald-400" : "border-l-slate-200";

  return (
    <div
      className={`flex flex-col rounded-2xl border border-slate-200 border-l-4 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${accent}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{subject.canonicalName}</p>
          <p className="truncate text-xs text-slate-400">{subject.fullName}</p>
        </div>
        <span className={`${BADGE} ${BADGE_VARIANTS.neutral} shrink-0`}>{subject.branchName}</span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>
          <DocumentIcon className="h-3 w-3" /> {subject.paperCount} paper{subject.paperCount === 1 ? "" : "s"}
        </span>
        {!saved && <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>Not priced yet</span>}
        {isDirty && <span className={`${BADGE} ${BADGE_VARIANTS.amber}`}>Unsaved</span>}
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-500">Amount ({currency})</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setField("amount", e.target.value)}
            placeholder="e.g. 199"
            className={`${FORM_INPUT} py-1.5 text-sm`}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-500">Valid for (days)</label>
          <input
            type="number"
            min="1"
            value={days}
            onChange={(e) => setField("days", e.target.value)}
            className={`${FORM_INPUT} py-1.5 text-sm`}
          />
        </div>
      </div>

      <div className="mt-3.5 flex items-end justify-between gap-2 rounded-xl bg-gradient-to-br from-slate-50 to-white px-3 py-2.5">
        <div>
          <p className="text-[11px] font-medium text-slate-400">{formatValidity(Number(days)) || "—"}</p>
          <span className="text-lg font-extrabold text-slate-900">{isValid ? formatCurrency(amount, currency) : "—"}</span>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={!isDirty || !isValid || isSaving}
          className={`${BTN_PRIMARY} w-auto px-4 py-1.5 text-xs`}
        >
          {isSaving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

export default function SubjectPricingGrid({ subjects, currency, onSaveOne, savingSubjectId }) {
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");

  const branches = useMemo(() => {
    const set = new Map();
    for (const s of subjects) if (s.branchId) set.set(s.branchId, s.branchName);
    return Array.from(set.entries()).map(([id, name]) => ({ id, name }));
  }, [subjects]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return subjects.filter((s) => {
      const matchesSearch = !term || s.canonicalName.toLowerCase().includes(term) || s.fullName.toLowerCase().includes(term);
      const matchesBranch = branchFilter === "all" || s.branchId === branchFilter;
      return matchesSearch && matchesBranch;
    });
  }, [subjects, search, branchFilter]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-xs flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subjects…"
            className={`${FORM_INPUT} py-2 pl-9 text-sm`}
          />
        </div>
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className={`${FORM_INPUT} max-w-[12rem] py-2 text-sm`}
        >
          <option value="all">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-4`}>No subjects match your filters.</div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((subject) => (
            <SubjectCard key={subject.id} subject={subject} currency={currency} onSave={onSaveOne} isSaving={savingSubjectId === subject.id} />
          ))}
        </div>
      )}
    </div>
  );
}
