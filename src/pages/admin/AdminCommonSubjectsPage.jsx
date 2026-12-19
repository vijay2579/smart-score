import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import ConfirmDialog from "../../components/core/ConfirmDialog";
import Loader from "../../components/core/Loader";
import { CloseIcon } from "../../components/icons";
import { useToast } from "../../context/ToastContext";
import {
  useGetAdminCommonSubjectsQuery,
  useGetAdminProgramBranchesQuery,
  useGetContributionProgramsQuery,
  useGetContributionUniversitiesQuery,
  useMergeAdminSubjectsMutation,
  useSaveAdminSubjectBranchesMutation,
} from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";

const SELECT = "min-h-8 rounded-md border border-slate-300 bg-white px-2 text-[12px]";
const SCHEME_LABEL = (scheme) => (scheme?.name || "").replace(/\s*Scheme\s*$/i, "") || "—";

// Admin screen for common subjects (v2-common-subjects).
// One `subject` row can be taught in several branches; `subject_branch`
// holds that list. "Also taught in" edits the manual memberships through
// admin_set_subject_manual_branches; "Merge" folds duplicate per-branch
// subject rows into one through admin_merge_subjects (with confirmation).
export default function AdminCommonSubjectsPage() {
  const { showToast } = useToast();
  const [universityId, setUniversityId] = useState("");
  const [programId, setProgramId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [semester, setSemester] = useState("");
  const [search, setSearch] = useState("");
  const [onlyShared, setOnlyShared] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [editing, setEditing] = useState(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState("");
  const [confirmMerge, setConfirmMerge] = useState(false);

  const { data: universities = [], isError: universitiesError } = useGetContributionUniversitiesQuery();
  const { data: programs = [], isError: programsError } = useGetContributionProgramsQuery(universityId, { skip: !universityId });
  const { data: branches = [], isError: branchesError } = useGetAdminProgramBranchesQuery(programId, { skip: !programId });
  const branchById = useMemo(() => new Map(branches.map((branch) => [branch.id, branch])), [branches]);
  const branchName = (id) => branchById.get(id)?.name || "—";
  const effectiveBranchId = branchId && branchById.has(branchId) ? branchId : "";
  const { data: subjects = [], isLoading, isFetching, isError } = useGetAdminCommonSubjectsQuery(
    { programId, branchId: effectiveBranchId, semester, search },
    { skip: !programId },
  );
  const [saveBranches, { isLoading: savingBranches }] = useSaveAdminSubjectBranchesMutation();
  const [mergeSubjects, { isLoading: merging }] = useMergeAdminSubjectsMutation();

  const rows = onlyShared ? subjects.filter((subject) => subject.branch_ids.length > 1) : subjects;
  const selected = rows.filter((subject) => selectedIds.includes(subject.id));
  const sourceIds = selected.map((subject) => subject.id).filter((id) => id !== mergeTarget);
  const allSelected = rows.length > 0 && selected.length === rows.length;

  function toggleSelected(id) {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  }

  async function handleSaveBranches(subjectId, branchIds) {
    try {
      await saveBranches({ subjectId, branchIds }).unwrap();
      showToast("Branches saved.");
      setEditing(null);
    } catch (error) {
      showToast(error?.message || "Couldn't save branches.", { type: "error" });
    }
  }

  async function handleMerge() {
    try {
      const result = await mergeSubjects({ targetId: mergeTarget, sourceIds }).unwrap();
      showToast(`Merged ${result?.merged ?? sourceIds.length} subject${sourceIds.length === 1 ? "" : "s"}.`);
      setSelectedIds([]);
      setMergeOpen(false);
      setConfirmMerge(false);
    } catch (error) {
      showToast(error?.message || "Couldn't merge subjects.", { type: "error" });
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load subjects. Please refresh the page." : null}</Banner>
          <Banner>{universitiesError || programsError || branchesError ? "Couldn't load universities, programs or branches. Reload the page to try again." : null}</Banner>
          <div className="flex flex-wrap items-center gap-1.5">
            <select className={SELECT} value={universityId} aria-label="University"
              onChange={(e) => { setUniversityId(e.target.value); setProgramId(""); setBranchId(""); }}>
              <option value="">Select university</option>
              {universities.map((u) => <option key={u.id} value={u.id}>{u.short_name || u.name}</option>)}
            </select>
            <select className={SELECT} value={programId} disabled={!universityId} aria-label="Program"
              onChange={(e) => { setProgramId(e.target.value); setBranchId(""); setSelectedIds([]); }}>
              <option value="">Select program</option>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className={SELECT} value={effectiveBranchId} disabled={!programId} aria-label="Branch"
              onChange={(e) => setBranchId(e.target.value)}>
              <option value="">All branches</option>
              {branches.filter((b) => !b.is_common).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select className={SELECT} value={semester} aria-label="Year"
              onChange={(e) => setSemester(e.target.value)}>
              <option value="">Any year</option>
              {[1, 2, 3, 4].map((year) => <option key={year} value={year}>Year {year}</option>)}
            </select>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Subject or code…" className={`${SELECT} min-w-44`} />
            <AppButton type="button" size="xs" variant="filter" active={onlyShared} onClick={() => setOnlyShared((v) => !v)}>
              Shared in 2+ branches
            </AppButton>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            One subject row can be taught in several branches. "Also taught in" controls which other branches see it. Merge folds duplicate per-branch subjects (for example the same paper with different codes) into one.
          </p>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white/90 px-3 py-1.5 lg:px-5">
            <span className="text-[11px] font-medium text-slate-700">{selected.length} selected</span>
            <AppButton size="xs" variant="primary" disabled={selected.length < 2} onClick={() => { setMergeTarget(selected[0].id); setMergeOpen(true); }}>
              Merge duplicates…
            </AppButton>
            <AppButton size="xs" variant="secondary" onClick={() => setSelectedIds([])}>Clear</AppButton>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 py-2">
        {!programId ? (
          <div className={`${EMPTY_STATE} text-xs`}>Choose a university and program to manage its subjects.</div>
        ) : isLoading ? (
          <div className="flex justify-center py-10"><Loader label="Loading subjects…" /></div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>{onlyShared ? "No subject is taught in more than one branch here. Untick the filter to see all." : "No subjects match your filters."}</div>
        ) : (
          <div className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
            <table className="w-full text-left text-[12px]">
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-2.5 py-1.5">
                    <input type="checkbox" aria-label="Select all" checked={allSelected}
                      onChange={() => setSelectedIds(allSelected ? [] : rows.map((s) => s.id))} />
                  </th>
                  <th className="px-3 py-1.5">Subject</th>
                  <th className="hidden px-3 py-1.5 md:table-cell">Codes</th>
                  <th className="px-3 py-1.5">Also taught in</th>
                  <th className="px-3 py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((subject) => {
                  const others = subject.branch_ids.filter((id) => id !== subject.branch_id);
                  return (
                    <tr key={subject.id} className="align-top">
                      <td className="px-2.5 py-2">
                        <input type="checkbox" aria-label={`Select ${subject.full_name}`} checked={selectedIds.includes(subject.id)}
                          onChange={() => toggleSelected(subject.id)} />
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-900">{subject.full_name || subject.canonical_name}</p>
                        <p className="text-[11px] text-slate-500">
                          Primary: {subject.branch?.name || "—"} · {subject.subject_alias.length} code{subject.subject_alias.length === 1 ? "" : "s"}
                        </p>
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {subject.subject_alias.map((alias) => (
                            <span key={alias.id} className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.neutral}`} title={`${alias.full_name || ""} · Semester ${alias.semester}`}>
                              {alias.code || "no code"} · {SCHEME_LABEL(alias.scheme)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {others.length === 0 ? (
                          <span className="text-[11px] text-slate-400">Only its own branch</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {others.map((id) => (
                              <span key={id} className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.green}`}>{branchName(id)}</span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <AppButton size="xs" variant="outline" onClick={() => setEditing(subject)}>Edit branches</AppButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <EditBranchesModal
          subject={editing}
          branches={branches}
          saving={savingBranches}
          onClose={() => setEditing(null)}
          onSave={(branchIds) => handleSaveBranches(editing.id, branchIds)}
        />
      )}

      {mergeOpen && (
        <MergeSubjectsModal
          selected={selected}
          branches={branchById}
          targetId={mergeTarget}
          onTargetChange={setMergeTarget}
          onCancel={() => setMergeOpen(false)}
          onNext={() => setConfirmMerge(true)}
        />
      )}

      {confirmMerge && (
        <ConfirmDialog
          title="Merge these subjects into one?"
          danger
          loading={merging}
          confirmLabel={`Merge ${sourceIds.length} subject${sourceIds.length === 1 ? "" : "s"}`}
          message={`All papers, topics, questions and student unlocks from ${sourceIds.length === 1 ? "the other subject" : `the other ${sourceIds.length} subjects`} will move to "${selected.find((s) => s.id === mergeTarget)?.full_name}". The duplicate subjects are then deleted. This can't be undone here.`}
          onConfirm={handleMerge}
          onCancel={() => setConfirmMerge(false)}
        />
      )}
    </div>
  );
}

function ModalShell({ title, onClose, children }) {
  useEffect(() => {
    function onKey(event) { if (event.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function EditBranchesModal({ subject, branches, saving, onClose, onSave }) {
  const selectable = branches.filter((branch) => !branch.is_common);
  const membership = new Map((subject.subject_branch ?? []).map((m) => [m.branch_id, m.source]));
  const [checked, setChecked] = useState(() => {
    const initial = new Set((subject.subject_branch ?? []).filter((m) => m.source === "manual").map((m) => m.branch_id));
    initial.add(subject.branch_id);
    return initial;
  });

  // The RPC replaces the whole set of manual memberships. Automatic links
  // (upload resolution, VTU catalog) are kept, so only rows the admin owns
  // are sent; the primary branch must always stay linked.
  const manualIds = [...checked].filter((id) => id === subject.branch_id || !membership.has(id) || membership.get(id) === "manual");

  function toggle(id) {
    if (id === subject.branch_id) return;
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <ModalShell title={`Also taught in · ${subject.full_name || subject.canonical_name}`} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {selectable.length === 0 ? (
          <p className="text-sm text-slate-500">No branches in this program.</p>
        ) : (
          <ul className="space-y-1.5">
            {selectable.map((branch) => {
              const isPrimary = branch.id === subject.branch_id;
              const autoSource = membership.get(branch.id);
              const isAuto = autoSource && autoSource !== "manual" && !isPrimary;
              return (
                <li key={branch.id}>
                  <label className={`flex items-center gap-2 text-sm ${isAuto || isPrimary ? "text-slate-500" : "text-slate-800"}`}>
                    <input type="checkbox" checked={isPrimary || checked.has(branch.id)} disabled={isPrimary || Boolean(isAuto)} onChange={() => toggle(branch.id)} />
                    <span className="flex-1">{branch.name}</span>
                    {isPrimary && <span className="text-[10px] uppercase tracking-wide text-slate-400">Primary</span>}
                    {isAuto && <span className="text-[10px] text-slate-400">auto ({autoSource})</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <AppButton variant="outline" size="sm" onClick={onClose} disabled={saving}>Cancel</AppButton>
        <AppButton variant="primary" size="sm" onClick={() => onSave(manualIds)} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </AppButton>
      </div>
    </ModalShell>
  );
}

function MergeSubjectsModal({ selected, branches, targetId, onTargetChange, onCancel, onNext }) {
  return (
    <ModalShell title="Merge duplicate subjects" onClose={onCancel}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 text-sm">
        <p className="mb-3 text-slate-600">
          Choose the subject to keep. The others are merged into it: their branch memberships, papers, topics and aliases move over, then the duplicates are deleted. Subjects must share a university and program, and must not have the same scheme/code.
        </p>
        <ul className="space-y-1.5">
          {selected.map((subject) => (
            <li key={subject.id}>
              <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <input type="radio" name="merge-target" className="mt-1" checked={targetId === subject.id} onChange={() => onTargetChange(subject.id)} />
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">{subject.full_name || subject.canonical_name}</span>
                  <span className="block text-[11px] text-slate-500">
                    {subject.branch?.name || branches.get(subject.branch_id)?.name || "—"} ·{" "}
                    {subject.subject_alias.map((alias) => `${alias.code || "no code"} (${SCHEME_LABEL(alias.scheme)})`).join(", ") || "no codes"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <AppButton variant="outline" size="sm" onClick={onCancel}>Cancel</AppButton>
        <AppButton variant="danger" size="sm" disabled={!targetId} onClick={onNext}>Review &amp; merge</AppButton>
      </div>
    </ModalShell>
  );
}
