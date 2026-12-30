import { useEffect, useState } from "react";
import SchemeChips from "../../components/core/SchemeChips";
import AppButton from "../../components/core/AppButton";
import ConfirmDialog from "../../components/core/ConfirmDialog";
import Loader from "../../components/core/Loader";
import { useToast } from "../../context/ToastContext";
import { useDeletePaperContributionMutation, useGetAdminPaperContributionsQuery, useModeratePaperContributionMutation, usePublishPaperContributionMutation } from "../../store/contentApi";
import { supabase } from "../../utils/supabase";

const PAGE_SIZE = 20;
const STATUS_LABELS = { pending: "Needs review", accepted: "Approved", duplicate: "Duplicate", rejected: "Rejected", failed: "Failed" };

function displayName(row) {
  const user = row.uploader;
  return user?.full_name || [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "Student";
}

function academicContext(row) {
  const alias = row.subject_alias;
  const subject = alias?.subject;
  const branch = row.branch || subject?.branch;
  const university = branch?.program?.university;
  return [university?.short_name || university?.name, branch?.program?.name, branch?.name, `Semester ${row.semester ?? alias?.semester}`, subject?.canonical_name || subject?.full_name || row.custom_subject_name, row.scheme?.name || alias?.scheme?.name]
	.filter(Boolean).join(" · ");
}

function Metadata({ metadata }) {
  const labels = [
	["Header subject", metadata?.subject_name],
	["Subject code", metadata?.subject_code],
	["Program", metadata?.program],
	["Semester", metadata?.semester],
	["Printed scheme", metadata?.scheme_name],
	["Exam year", metadata?.exam_year],
	["Exam session", metadata?.exam_session],
	["Exam variant", metadata?.exam_variant],
  ].filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (!labels.length) return <span className="text-slate-400">No header metadata</span>;
  return <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] sm:grid-cols-4">{labels.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-slate-400">{label}</dt><dd className="truncate font-medium text-slate-700">{String(value)}</dd></div>)}</dl>;
}

export default function AdminPaperContributionsPage() {
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [scheme, setScheme] = useState("all");
  const { data, isLoading, isError, isFetching } = useGetAdminPaperContributionsQuery({ page, pageSize: PAGE_SIZE, search, status, scheme });
  const [schemeChoices, setSchemeChoices] = useState([]);
  useEffect(() => {
const found = new Map();
for (const row of data?.rows ?? []) if (row.scheme?.name && row.scheme_id) found.set(row.scheme_id, row.scheme.name);
if (found.size) setSchemeChoices((prev) => {
  const merged = new Map(prev.map((s) => [s.value, s.label]));
  for (const [id, name] of found) merged.set(id, name);
  return [...merged].map(([value, label]) => ({ value, label: label.replace(/\s*Scheme\s*$/i, "") + " Scheme" }));
});
  }, [data]);
  const [moderateContribution, { isLoading: isModerating }] = useModeratePaperContributionMutation();
  const [deleteContribution, { isLoading: isDeleting }] = useDeletePaperContributionMutation();
  const [publishContribution, { isLoading: isPublishing }] = usePublishPaperContributionMutation();
  const [confirmRow, setConfirmRow] = useState(null);
  const rows = data?.rows ?? [];
  const pageCount = Math.max(1, Math.ceil((data?.totalCount ?? 0) / PAGE_SIZE));
  async function downloadPaper(row) {
	if (!row.storage_path) {
	  showToast("This contribution does not have a downloadable file.", { type: "error" });
	  return;
	}
	const downloadTab = window.open("about:blank", "_blank");
	if (!downloadTab) {
	  showToast("Allow pop-ups to download this paper.", { type: "error" });
	  return;
	}
	downloadTab.opener = null;
	try {
	  const { data: signed, error } = await supabase.storage.from("student-paper-contributions")
		.createSignedUrl(row.storage_path, 120, { download: row.file_name });
	  if (error || !signed?.signedUrl) throw error || new Error("Could not create a secure download link.");
	  downloadTab.location.replace(signed.signedUrl);
	} catch (error) {
	  downloadTab.close();
	  showToast(error?.message || "Could not create a secure download link.", { type: "error" });
	}
  }

  async function reviewContribution(row, decision) {
	try {
	  const result = await moderateContribution({ contributionId: row.id, decision }).unwrap();
	  if (result?.status === "duplicate") {
		showToast("This submission matches an existing paper; it was marked as a duplicate and no credits were awarded.", { type: "error" });
	  } else {
		  showToast(decision === "approve" ? "Paper approved and credits awarded. Use “Publish” to add it to the question bank." : "Paper rejected. No credits were awarded.", { type: "success" });
	  }
	} catch (error) {
	  showToast(error?.data?.message || error?.message || "Could not update the paper review.", { type: "error" });
	}
  }

  async function publishPaper(row) {
	try {
	  const result = await publishContribution(row.id).unwrap();
	  if (result?.status === "PUBLISHED") {
		showToast("Paper published to the question bank. Parsing has started; track it under Import papers.", { type: "success" });
	  } else {
		showToast(result?.reason || "The paper pipeline did not accept this file.", { type: "error" });
	  }
	} catch (error) {
	  showToast(error?.data?.message || error?.message || "Could not publish this paper.", { type: "error" });
	}
  }

  async function confirmDelete() {
	if (!confirmRow) return;
	try {
	  await deleteContribution(confirmRow.id).unwrap();
	  showToast("Contribution and its stored PDF were deleted.", { type: "success" });
	  setConfirmRow(null);
	} catch (error) {
	  showToast(error?.data?.message || error?.message || "Could not delete this contribution.", { type: "error" });
	}
  }

  function updateFilter(setter, value) {
	setter(value);
	setPage(1);
  }

  if (isLoading) return <div className="flex justify-center py-12"><Loader label="Loading student paper uploads…" /></div>;
  if (isError) return <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">Couldn’t load student paper contributions. Refresh the page or check the database migration.</div>;

  return (
	<div className="h-full min-h-0 overflow-y-auto px-3 py-4 lg:px-5">
	  <div className="mx-auto max-w-6xl">
		<header className="mb-4 flex flex-wrap items-end justify-between gap-3">
		  <div>
			<h1 className="text-lg font-extrabold text-slate-900">Student paper contributions</h1>
			<p className="mt-1 text-xs text-slate-500">Review submissions, approve eligible papers for processing, or reject them. Downloads are securely restricted to admins.</p>
		  </div>
		</header>
		<div className="mb-3 flex flex-col gap-2 sm:flex-row">
		  <input className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={search} onChange={(event) => updateFilter(setSearch, event.target.value)} placeholder="Search subject, branch, uploader, or file name" aria-label="Search student contributions" />
		  <select className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={status} onChange={(event) => updateFilter(setStatus, event.target.value)} aria-label="Filter by contribution status">
			<option value="all">All statuses</option><option value="pending">Needs review</option><option value="accepted">Approved</option><option value="duplicate">Duplicate</option><option value="rejected">Rejected</option><option value="failed">Failed</option>
		  </select>
		</div>
		<SchemeChips className="mb-3" value={scheme} onChange={(next) => updateFilter(setScheme, next)} options={schemeChoices} />
		{isFetching && <p className="mb-2 text-xs text-slate-500" role="status">Updating results…</p>}
		{!rows.length ? <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No student contributions match this filter.</div> : (
		  <div className="space-y-2">
			{rows.map((row) => (
			  <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
				  <div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
					  <h2 className="max-w-full truncate text-sm font-bold text-slate-900">{row.file_name}</h2>
					  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${row.status === "accepted" ? "bg-emerald-100 text-emerald-700" : row.status === "pending" || row.status === "duplicate" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"}`}>{STATUS_LABELS[row.status] || row.status}</span>
					  {row.status === "accepted" && (row.published_paper_id
						? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">In question bank</span>
						: <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">Not published</span>)}
					</div>
					<p className="mt-1 text-[11px] text-slate-500">{academicContext(row) || "Academic context unavailable"}</p>
					<p className="mt-1 text-[11px] text-slate-500">Uploaded by <strong className="font-semibold text-slate-700">{displayName(row)}</strong> · {new Date(row.created_at).toLocaleString()} {row.credits_awarded > 0 ? `· ${row.credits_awarded} credit${row.credits_awarded === 1 ? "" : "s"} awarded` : ""}</p>
					<Metadata metadata={row.extracted_metadata} />
					{row.status === "duplicate" && <p className="mt-2 text-xs font-medium text-amber-800">Duplicate submission — no credits awarded.{row.duplicate_question_paper_id ? ` Existing paper: ${row.duplicate_question_paper_id}` : row.duplicate_contribution_id ? ` Existing contribution: ${row.duplicate_contribution_id}` : ""}</p>}
					{row.status === "failed" && row.failure_detail && <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{row.failure_detail}</p>}
					{row.status === "accepted" && !row.published_paper_id && row.publish_detail && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Last publish attempt: {row.publish_detail}</p>}
				  </div>
				  <div className="flex flex-wrap gap-2">
					{row.storage_path && <AppButton size="xs" variant="outline" onClick={() => downloadPaper(row)}>Download PDF</AppButton>}
					  <AppButton size="xs" variant="outline" className="!text-red-600" onClick={() => setConfirmRow(row)} disabled={isDeleting}>Delete</AppButton>
					  {row.status === "accepted" && !row.published_paper_id && row.storage_path && (
						<AppButton size="xs" onClick={() => publishPaper(row)} disabled={isPublishing || isDeleting}>Publish to question bank</AppButton>
					  )}
					  {row.status === "pending" && <>
						  <AppButton size="xs" onClick={() => reviewContribution(row, "approve")} disabled={isModerating || isDeleting}>Approve &amp; award credit</AppButton>
					  <AppButton size="xs" variant="outline" onClick={() => reviewContribution(row, "reject")} disabled={isModerating}>Reject</AppButton>
					</>}
				  </div>
				</div>
			  </article>
			))}
		  </div>
		)}
		<div className="mt-4 flex items-center justify-between text-xs text-slate-600">
		  <span>{data?.totalCount ?? 0} submissions · Page {page} of {pageCount}</span>
		  <div className="flex gap-2"><AppButton size="xs" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</AppButton><AppButton size="xs" variant="outline" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</AppButton></div>
		</div>
	  </div>
	  {confirmRow && (
		<ConfirmDialog
		  title="Delete this contribution?"
		  message={`"${confirmRow.file_name}" and its stored PDF will be permanently deleted. This cannot be undone.`}
		  confirmLabel="Delete"
		  danger
		  loading={isDeleting}
		  onConfirm={confirmDelete}
		  onCancel={() => !isDeleting && setConfirmRow(null)}
		/>
	  )}
	</div>
  );
}
