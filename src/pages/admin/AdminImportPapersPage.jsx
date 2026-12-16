import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import { supabase } from "../../utils/supabase";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE, FORM_INPUT, FORM_LABEL, PAGE_CONTAINER } from "../../styles/ui";

// Bulk import of question papers (admin).
// Edge function: supabase/functions/admin-import-papers
//   1. sign    -> signed upload URLs (private paper-inbox bucket)
//   2. upload  -> browser -> storage (no server payload limit)
//   3. preview -> Gemini reads each header; NEW / DUPLICATE / INVALID
//   4. import  -> copy to VTU/BE/<scheme>/<branch>/<sem>/<code>/<file>.pdf
//                 and hand off to handle-paper-upload + parse-question-paper
const SIGN_CHUNK = 50;
const PREVIEW_CHUNK = 24;
const IMPORT_CHUNK = 20;

const STATUS_VARIANT = {
  NEW: BADGE_VARIANTS.blue,
  DUPLICATE: BADGE_VARIANTS.amber,
  INVALID: BADGE_VARIANTS.red,
  IMPORTED: BADGE_VARIANTS.green,
  REJECTED: BADGE_VARIANTS.red,
  FAILED: BADGE_VARIANTS.red,
  QUEUED: BADGE_VARIANTS.neutral,
  UPLOADED: BADGE_VARIANTS.neutral,
  UPLOAD_FAILED: BADGE_VARIANTS.red,
};

const VARIANT_OPTIONS = ["REGULAR", "SUPPLEMENTARY", "MAKEUP", "REVALUATION", "SUMMER"];

async function callFn(body) {
  const { data, error } = await supabase.functions.invoke("admin-import-papers", { body });
  if (error) {
    let message = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) message = ctx.error;
    } catch {
      /* keep original */
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function StatusBadge({ status }) {
  if (!status) return null;
  return <span className={`${BADGE} ${STATUS_VARIANT[status] ?? BADGE_VARIANTS.neutral}`}>{status}</span>;
}

export default function AdminImportPapersPage() {
  const [branches, setBranches] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [defaultBranch, setDefaultBranch] = useState("CSE");
  const [defaultSchemeYear, setDefaultSchemeYear] = useState("");
  const [rows, setRows] = useState([]);
  const [phase, setPhase] = useState("idle"); // idle | uploading | previewing | ready | importing | done
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState("");
  const [status, setStatus] = useState(null);
  const fileInput = useRef(null);

  useEffect(() => {
    (async () => {
      const [b, s] = await Promise.all([
        supabase.from("branch").select("code, name").eq("is_active", true).order("code"),
        supabase.from("scheme").select("year_start, name").order("year_start", { ascending: false }),
      ]);
      setBranches(b.data ?? []);
      setSchemes(s.data ?? []);
      if (s.data?.length) setDefaultSchemeYear(String(s.data[0].year_start));
    })();
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const data = await callFn({ action: "status" });
      setStatus(data);
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const t = setInterval(refreshStatus, 10000);
    return () => clearInterval(t);
  }, [refreshStatus]);

  const counts = useMemo(() => {
    const c = {};
    rows.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [rows]);

  const updateRow = (path, patch) =>
    setRows((prev) => prev.map((r) => (r.path === path ? { ...r, ...patch } : r)));

  async function handleFiles(fileList) {
    setError("");
    const files = Array.from(fileList ?? []).filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (files.length === 0) return;
    setPhase("uploading");
    setProgress({ done: 0, total: files.length });
    try {
      const newRows = [];
      for (const part of chunk(files, SIGN_CHUNK)) {
        const signed = await callFn({ action: "sign", files: part.map((f) => f.name) });
        await Promise.all(
          signed.files.map(async (s, i) => {
            const file = part[i];
            if (!s.ok) {
              newRows.push({ path: `local:${file.name}`, file_name: file.name, status: "UPLOAD_FAILED", reason: s.error });
              return;
            }
            const { error: upErr } = await supabase.storage
              .from("paper-inbox")
              .uploadToSignedUrl(s.path, s.token, file, { contentType: "application/pdf" });
            if (upErr) {
              newRows.push({ path: s.path, file_name: file.name, status: "UPLOAD_FAILED", reason: upErr.message });
            } else {
              newRows.push({ path: s.path, file_name: file.name, status: "UPLOADED" });
            }
            setProgress((p) => ({ ...p, done: p.done + 1 }));
          }),
        );
      }
      setRows((prev) => [...prev, ...newRows]);
      await runPreview(newRows.filter((r) => r.status === "UPLOADED"));
    } catch (err) {
      setError(err.message);
      setPhase("idle");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function runPreview(targets) {
    setPhase("previewing");
    setProgress({ done: 0, total: targets.length });
    const defaults = { scheme_year: defaultSchemeYear ? Number(defaultSchemeYear) : null };
    try {
      for (const part of chunk(targets, PREVIEW_CHUNK)) {
        const data = await callFn({ action: "preview", paths: part.map((r) => r.path), defaults });
        const byPath = new Map(data.rows.map((r) => [r.path, r]));
        setRows((prev) =>
          prev.map((r) => {
            const p = byPath.get(r.path);
            if (!p) return r;
            return { ...r, ...p, branch: r.branch ?? defaultBranch, variant: p.variant ?? "REGULAR" };
          }),
        );
        setProgress((p) => ({ ...p, done: p.done + part.length }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPhase("ready");
    }
  }

  function retryPreviews() {
    const targets = rows.filter((r) => r.status === "INVALID" && r.path.startsWith("inbox/"));
    if (targets.length) runPreview(targets);
  }

  async function handleImport() {
    const targets = rows.filter((r) => r.status === "NEW");
    if (targets.length === 0) return;
    setError("");
    setPhase("importing");
    setProgress({ done: 0, total: targets.length });
    try {
      for (const part of chunk(targets, IMPORT_CHUNK)) {
        const data = await callFn({
          action: "import",
          items: part.map((r) => ({
            path: r.path,
            scheme_year: Number(r.scheme_year),
            branch: r.branch,
            semester: Number(r.semester),
            code: r.code,
            year: Number(r.year),
            session: r.session,
            variant: r.variant || "REGULAR",
          })),
        });
        const byPath = new Map(data.results.map((x) => [x.path, x]));
        setRows((prev) =>
          prev.map((r) => {
            const res = byPath.get(r.path);
            if (!res) return r;
            return { ...r, status: res.status, reason: res.reason ?? r.reason, dest: res.dest, paper_id: res.paper_id };
          }),
        );
        setProgress((p) => ({ ...p, done: p.done + part.length }));
      }
      setPhase("done");
      refreshStatus();
    } catch (err) {
      setError(err.message);
      setPhase("ready");
    }
  }

  const busy = ["uploading", "previewing", "importing"].includes(phase);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className={PAGE_CONTAINER}>
      <h1 className="text-xl font-bold text-slate-900 mb-1">Import question papers</h1>
      <p className="text-sm text-slate-600 mb-4">
        Select many PDFs at once. Each paper's header is read to detect scheme, subject code, semester,
        exam session and exam type. Nothing is saved until you press Import; duplicates are skipped.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label className={FORM_LABEL}>Default branch (for files without a branch)</label>
          <select className={FORM_INPUT} value={defaultBranch} onChange={(e) => setDefaultBranch(e.target.value)}>
            {branches.map((b) => (
              <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={FORM_LABEL}>Default scheme (only used if the code is unreadable)</label>
          <select className={FORM_INPUT} value={defaultSchemeYear} onChange={(e) => setDefaultSchemeYear(e.target.value)}>
            {schemes.map((s) => (
              <option key={s.year_start} value={s.year_start}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          disabled={busy}
          onChange={(e) => handleFiles(e.target.files)}
          className="text-sm"
        />
        <AppButton disabled={busy || counts.NEW === 0} onClick={handleImport}>
          Import {counts.NEW ? `${counts.NEW} new paper${counts.NEW === 1 ? "" : "s"}` : "new papers"}
        </AppButton>
        <AppButton variant="secondary" disabled={busy || !counts.INVALID} onClick={retryPreviews}>
          Re-read {counts.INVALID || ""} unreadable
        </AppButton>
      </div>

      {busy && (
        <div className="mb-4">
          <div className="text-xs text-slate-600 mb-1">
            {phase === "uploading" ? "Uploading" : phase === "previewing" ? "Reading headers" : "Importing"}{" "}
            {progress.done}/{progress.total}
          </div>
          <div className="h-2 w-full rounded bg-slate-100">
            <div className="h-2 rounded bg-blue-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {error && <Banner variant="error" className="mb-4">{error}</Banner>}

      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {["UPLOADED", "NEW", "DUPLICATE", "INVALID", "IMPORTED", "REJECTED", "FAILED", "UPLOAD_FAILED"].map(
            (k) => counts[k] ? <span key={k}><StatusBadge status={k} /> {counts[k]}</span> : null,
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <div className={EMPTY_STATE}>No files selected yet.</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-2 py-2">File</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2">Scheme</th>
                <th className="px-2 py-2">Branch</th>
                <th className="px-2 py-2">Sem</th>
                <th className="px-2 py-2">Code</th>
                <th className="px-2 py-2">Year</th>
                <th className="px-2 py-2">Session</th>
                <th className="px-2 py-2">Type</th>
                <th className="px-2 py-2">Subject</th>
                <th className="px-2 py-2">Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const editable = r.status === "NEW" || r.status === "INVALID";
                return (
                  <tr key={r.path} className="border-t border-slate-100 align-top">
                    <td className="px-2 py-1.5 max-w-[220px] truncate" title={r.file_name}>{r.file_name}</td>
                    <td className="px-2 py-1.5"><StatusBadge status={r.status} /></td>
                    <td className="px-2 py-1.5">
                      <select
                        disabled={!editable} className={FORM_INPUT}
                        value={r.scheme_year ?? ""} onChange={(e) => updateRow(r.path, { scheme_year: e.target.value })}
                      >
                        <option value="">?</option>
                        {schemes.map((s) => <option key={s.year_start} value={s.year_start}>{s.year_start}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <select
                        disabled={!editable} className={FORM_INPUT}
                        value={r.branch ?? ""} onChange={(e) => updateRow(r.path, { branch: e.target.value })}
                      >
                        <option value="">?</option>
                        {branches.map((b) => <option key={b.code} value={b.code}>{b.code}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        disabled={!editable} className={`${FORM_INPUT} w-14`} type="number" min="1" max="8"
                        value={r.semester ?? ""} onChange={(e) => updateRow(r.path, { semester: e.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        disabled={!editable} className={`${FORM_INPUT} w-24`}
                        value={r.code ?? ""} onChange={(e) => updateRow(r.path, { code: e.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        disabled={!editable} className={`${FORM_INPUT} w-20`} type="number"
                        value={r.year ?? ""} onChange={(e) => updateRow(r.path, { year: e.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1.5">{r.session ?? "—"}</td>
                    <td className="px-2 py-1.5">
                      <select
                        disabled={!editable} className={FORM_INPUT}
                        value={r.variant ?? "REGULAR"} onChange={(e) => updateRow(r.path, { variant: e.target.value })}
                      >
                        {VARIANT_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 max-w-[200px] truncate" title={r.subject_name ?? ""}>{r.subject_name ?? "—"}</td>
                    <td className="px-2 py-1.5 max-w-[240px] text-slate-500" title={r.reason ?? ""}>{r.reason ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {status && (
        <div className="mt-8">
          <h2 className="text-base font-semibold text-slate-900 mb-2">Processing progress (auto-refresh 10s)</h2>
          <div className="flex flex-wrap gap-3 text-xs mb-3">
            {Object.entries(status.counts ?? {}).map(([k, v]) => (
              <span key={k} className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>{k}: {v}</span>
            ))}
          </div>
          {status.issues?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
              <div className="font-semibold mb-1 text-amber-800">Open issues</div>
              {status.issues.map((i) => (
                <div key={i.id} className="mb-1">
                  <b>{i.file_name ?? "—"}</b> — {i.title}: {i.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
