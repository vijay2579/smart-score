import { useEffect, useMemo, useRef, useState } from "react";
import AppButton from "../components/core/AppButton";
import Banner from "../components/core/Banner";
import Loader from "../components/core/Loader";
import PaymentProcessingOverlay from "../components/core/PaymentProcessingOverlay";
import { useAuth } from "../context/AuthContext";
import { PAGE_SHELL } from "../styles/ui";
import {
  useGetMyResultUsnQuery,
  useLookupStudentResultQuery,
  useStartVtuFetchSessionMutation,
  useSubmitVtuFetchResultMutation,
  useUpsertMyResultSemesterMutation,
} from "../store/contentApi";
import {
  VTU_GRADES,
  emptySubjectRow,
  formatCgpa,
  formatGradePoints,
  gradePointsFor,
  gradeTone,
  isValidUsn,
  normalizeUsnInput,
  previewSgpa,
} from "../utils/vtuResults";
import { downloadVtuResultPdf } from "../utils/vtuResultsPdf";
import { invokeAuthenticatedEdgeFunction } from "../utils/supabase";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/VtuResultsPage.scss";

const SEMESTER_OPTIONS = Array.from({ length: 8 }, (_, index) => index + 1);

const FALLBACK_EXAMS = [
  { id: "MJ26cbcs", label: "May/June 2026 · CBCS", path: "MJ26cbcs" },
  { id: "MJ26rvcbcs", label: "May/June 2026 · CBCS Revaluation", path: "MJ26rvcbcs" },
  { id: "D25J26Ecbcs", label: "Dec 2025 / Jan 2026 · CBCS", path: "D25J26Ecbcs" },
  { id: "D25J26RVcbcs", label: "Dec 2025 / Jan 2026 · CBCS Revaluation", path: "D25J26RVcbcs" },
];

const VTU_FETCH_MAX_ATTEMPTS = 3;
const CAPTCHA_LOAD_TIMEOUT_MS = 45000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout(promise, ms, timeoutMessage) {
  let timer;
  // Prevent unhandled rejection if the timed-out request finishes later.
  const guarded = Promise.resolve(promise).then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  );
  try {
    const raced = await Promise.race([
      guarded,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
    if (raced && typeof raced === "object" && "ok" in raced) {
      if (raced.ok) return raced.value;
      throw raced.error;
    }
    return raced;
  } finally {
    clearTimeout(timer);
  }
}

function vtuErrorMessage(error, fallback) {
  return String(error?.message || error?.error || fallback || "Something went wrong.");
}

function isRetryableVtuError(message) {
  const m = String(message || "").toLowerCase();
  if (!m) return true;
  // Don't burn retries on clear user/input problems.
  if (m.includes("usn must") || m.includes("not a valid usn") || m.includes("enter your")) return false;
  if (m.includes("sign in required")) return false;
  if (m.includes("already claimed")) return false;
  if (m.includes("no marksheet for")) return false;
  return true;
}

function FetchFromVtuModal({ initialUsn, onClose, onSaved }) {
  const [startSession, startState] = useStartVtuFetchSessionMutation();
  const [submitResult, submitState] = useSubmitVtuFetchResultMutation();
  const loadGenRef = useRef(0);

  const exams = FALLBACK_EXAMS;
  const [usn, setUsn] = useState(normalizeUsnInput(initialUsn || ""));
  const [examPath, setExamPath] = useState(exams[0]?.path || "MJ26cbcs");
  const [captchaCode, setCaptchaCode] = useState("");
  const [session, setSession] = useState(null);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({ usn: "", captcha: "" });
  const [touched, setTouched] = useState({ usn: false, captcha: false });
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [fetchingResult, setFetchingResult] = useState(false);

  const formBusy = fetchingResult || submitState.isLoading;
  const examLabel = exams.find((exam) => exam.path === examPath)?.label || examPath;

  const usnError = useMemo(() => {
    if (!usn) return "Enter your 10-character USN.";
    if (!isValidUsn(usn)) return "Use the format 4JN25EC074 (10 characters).";
    return "";
  }, [usn]);

  const captchaError = useMemo(() => {
    if (!captchaCode.trim()) return "Enter the captcha shown in the image.";
    if (captchaCode.trim().length < 4) return "Captcha looks too short.";
    return "";
  }, [captchaCode]);

  const showUsnError = (touched.usn || Boolean(fieldErrors.usn)) && usnError;
  const showCaptchaError = (touched.captcha || Boolean(fieldErrors.captcha)) && captchaError;

  async function loadCaptchaOnce(nextPath) {
    const data = await withTimeout(
      startSession({ examPath: nextPath }).unwrap(),
      CAPTCHA_LOAD_TIMEOUT_MS,
      "Captcha request timed out. Tap Refresh image.",
    );
    if (!data?.captchaBase64) {
      throw new Error("Captcha image was empty.");
    }
    return data;
  }

  async function loadCaptcha(
    nextPath = examPath,
    { clearFormError = true, maxAttempts = VTU_FETCH_MAX_ATTEMPTS, manageStatus = true } = {},
  ) {
    const gen = ++loadGenRef.current;
    if (clearFormError) setFormError("");
    setCaptchaCode("");
    setFieldErrors((current) => ({ ...current, captcha: "" }));
    setTouched((current) => ({ ...current, captcha: false }));
    setSession(null);
    if (manageStatus) {
      setCaptchaLoading(true);
    }

    let lastMessage = "Could not load VTU captcha.";
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (gen !== loadGenRef.current) return null;
      try {
        const data = await loadCaptchaOnce(nextPath);
        if (gen !== loadGenRef.current) return null;
        setSession(data);
        if (manageStatus) {
          setCaptchaLoading(false);
        }
        return data;
      } catch (loadError) {
        lastMessage = vtuErrorMessage(loadError, lastMessage);
        if (attempt < maxAttempts && isRetryableVtuError(lastMessage)) {
          await sleep(700 * attempt);
          continue;
        }
        break;
      }
    }

    if (gen !== loadGenRef.current) return null;
    if (manageStatus) {
      setCaptchaLoading(false);
      setFormError(`${lastMessage} Tap “Refresh image” to try again.`);
    }
    return null;
  }

  // Load captcha on open. Use a local cancelled flag (not loadGen bump) so
  // React Strict Mode remounts don't discard a successful first response.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      setCaptchaLoading(true);
      setFormError("");
      setSession(null);
      setCaptchaCode("");

      let lastMessage = "Could not load VTU captcha.";
      for (let attempt = 1; attempt <= VTU_FETCH_MAX_ATTEMPTS; attempt += 1) {
        if (cancelled) return;
        try {
          const data = await loadCaptchaOnce(examPath);
          if (cancelled) return;
          setSession(data);
          setCaptchaLoading(false);
          return;
        } catch (loadError) {
          lastMessage = vtuErrorMessage(loadError, lastMessage);
          if (attempt < VTU_FETCH_MAX_ATTEMPTS && isRetryableVtuError(lastMessage)) {
            await sleep(600 * attempt);
            continue;
          }
          break;
        }
      }

      if (cancelled) return;
      setCaptchaLoading(false);
      setFormError(`${lastMessage} Tap “Refresh image” to try again.`);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleExamChange(nextPath) {
    setExamPath(nextPath);
    await loadCaptcha(nextPath);
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    setFormError("");

    const formEl =
      event?.target instanceof HTMLFormElement
        ? event.target
        : event?.target?.closest?.(".vtu-results__modal")?.querySelector("form");
    const liveUsn = formEl?.querySelector?.("#vr-fetch-usn")?.value;
    const normalized = normalizeUsnInput(liveUsn || usn);
    if (normalized !== usn) setUsn(normalized);

    const liveCaptcha = formEl?.querySelector?.("#vr-fetch-captcha")?.value;
    const code = String(liveCaptcha || captchaCode)
      .replace(/\s+/g, "")
      .trim();
    if (code !== captchaCode) setCaptchaCode(code);

    const nextUsnError = !normalized
      ? "Enter your 10-character USN."
      : !isValidUsn(normalized)
        ? "Use the format 4JN25EC074 (10 characters)."
        : "";
    const nextCaptchaError = !code
      ? "Enter the captcha shown in the image."
      : code.length < 4
        ? "Captcha looks too short."
        : "";

    setTouched({ usn: true, captcha: true });
    setFieldErrors({ usn: nextUsnError, captcha: nextCaptchaError });

    if (nextUsnError || nextCaptchaError) return;

    if (!session?.token || !session?.sessionCookie) {
      setFormError("Captcha is not ready yet. Wait for the image, then try again.");
      return;
    }

    setFetchingResult(true);
    let lastMessage = "Could not fetch result from VTU.";
    let activeSession = session;
    let activeCode = code;

    for (let attempt = 1; attempt <= VTU_FETCH_MAX_ATTEMPTS; attempt += 1) {
      if (!activeSession?.token || !activeSession?.sessionCookie || !activeCode) {
        lastMessage = "Captcha session is not ready. Enter the captcha and try again.";
        break;
      }

      try {
        const data = await withTimeout(
          submitResult({
            usn: normalized,
            examPath,
            examLabel,
            token: activeSession.token,
            jsToken: activeSession.jsToken,
            sessionCookie: activeSession.sessionCookie,
            captchaCode: activeCode,
          }).unwrap(),
          45000,
          "VTU fetch timed out. Try again with a fresh captcha.",
        );
        setFetchingResult(false);
        onSaved?.(data);
        return;
      } catch (submitError) {
        lastMessage = vtuErrorMessage(submitError, lastMessage);
        const canRetry =
          attempt < VTU_FETCH_MAX_ATTEMPTS && isRetryableVtuError(lastMessage);

        if (!canRetry) break;

        await sleep(800 * attempt);

        const refreshed = await loadCaptcha(examPath, {
          clearFormError: false,
          maxAttempts: VTU_FETCH_MAX_ATTEMPTS,
          manageStatus: false,
        });
        activeSession = refreshed;
        activeCode = "";
        setCaptchaCode("");

        if (!refreshed) {
          lastMessage = `${lastMessage} Could not refresh captcha.`;
          break;
        }

        setFetchingResult(false);
        setFormError(`${lastMessage} A new captcha is ready — type it and tap Fetch & save again.`);
        return;
      }
    }

    setFetchingResult(false);
    setFormError(`${lastMessage} Check USN, exam, and captcha, then try again.`);
    await loadCaptcha(examPath, { clearFormError: false });
  }

  const captchaSrc = session?.captchaBase64
    ? `data:${session.captchaMime || "image/png"};base64,${session.captchaBase64}`
    : null;

  return (
    <div className="vtu-results__modal-backdrop" role="presentation" onClick={onClose}>
      {formBusy ? (
        <PaymentProcessingOverlay
          label="Fetching your VTU result…"
          detail="Talking to results.vtu.ac.in — please wait. Don’t close this page."
        />
      ) : null}
      <div
        className="vtu-results__modal vtu-results__modal--fetch"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vtu-fetch-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="vtu-results__modal-head">
          <div>
            <h2 id="vtu-fetch-title">Fetch from VTU</h2>
          </div>
          <button type="button" className="vtu-results__modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="vtu-results__modal-body vtu-results__fetch-form" onSubmit={handleSubmit} noValidate>
          {formError ? <Banner variant="error">{formError}</Banner> : null}

          <div className="vtu-results__field">
            <label htmlFor="vr-fetch-usn">University Seat Number</label>
            <input
              id="vr-fetch-usn"
              name="usn"
              className={`vtu-results__input vtu-results__input--usn${showUsnError ? " vtu-results__input--invalid" : ""}`}
              value={usn}
              onChange={(event) => {
                setUsn(normalizeUsnInput(event.target.value));
                setFieldErrors((current) => ({ ...current, usn: "" }));
              }}
              onBlur={() => setTouched((current) => ({ ...current, usn: true }))}
              placeholder="4JN25EC074"
              autoComplete="off"
              spellCheck={false}
              maxLength={10}
              disabled={formBusy}
              aria-invalid={Boolean(showUsnError)}
              aria-describedby={showUsnError ? "vr-fetch-usn-error" : undefined}
            />
            {showUsnError ? (
              <p id="vr-fetch-usn-error" className="vtu-results__field-error" role="alert">
                {usnError}
              </p>
            ) : (
              <p className="vtu-results__field-hint">10 characters · e.g. 4JN25EC074</p>
            )}
          </div>

          <div className="vtu-results__field">
            <label htmlFor="vr-fetch-exam">Exam portal</label>
            <select
              id="vr-fetch-exam"
              className="vtu-results__select"
              value={examPath}
              onChange={(event) => handleExamChange(event.target.value)}
              disabled={formBusy || captchaLoading}
            >
              {exams.map((exam) => (
                <option key={exam.id || exam.path} value={exam.path}>
                  {exam.label}
                </option>
              ))}
            </select>
          </div>

          <div className="vtu-results__captcha">
            <div className="vtu-results__captcha-image-wrap">
              <span className="vtu-results__captcha-label">Captcha</span>
              {captchaSrc ? (
                <img className="vtu-results__captcha-image" src={captchaSrc} alt="VTU captcha" />
              ) : (
                <div className="vtu-results__captcha-placeholder">
                  {captchaLoading || startState.isLoading
                    ? "Loading…"
                    : formError
                      ? "Failed — refresh"
                      : "Unavailable"}
                </div>
              )}
              <button
                type="button"
                className="vtu-results__captcha-refresh"
                onClick={() => loadCaptcha(examPath)}
                disabled={formBusy}
              >
                Refresh image
              </button>
            </div>

            <div className="vtu-results__field vtu-results__captcha-field">
              <label htmlFor="vr-fetch-captcha">Captcha code</label>
              <input
                id="vr-fetch-captcha"
                className={`vtu-results__input${showCaptchaError ? " vtu-results__input--invalid" : ""}`}
                value={captchaCode}
                onChange={(event) => {
                  setCaptchaCode(event.target.value.replace(/\s+/g, "").slice(0, 8));
                  setFieldErrors((current) => ({ ...current, captcha: "" }));
                }}
                onBlur={() => setTouched((current) => ({ ...current, captcha: true }))}
                placeholder="Type characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={8}
                disabled={formBusy || !captchaSrc}
                aria-invalid={Boolean(showCaptchaError)}
                aria-describedby={showCaptchaError ? "vr-fetch-captcha-error" : undefined}
              />
              {showCaptchaError ? (
                <p id="vr-fetch-captcha-error" className="vtu-results__field-error" role="alert">
                  {captchaError}
                </p>
              ) : (
                <p className="vtu-results__field-hint">Match the image exactly (case-sensitive)</p>
              )}
            </div>
          </div>

          <p className="vtu-results__fetch-note">
            Uses results.vtu.ac.in. Stay on this page while it loads. Credits may be guessed when VTU
            omits them. Not affiliated with VTU.
          </p>
        </form>

        <div className="vtu-results__modal-actions vtu-results__modal-actions--fetch">
          <AppButton type="button" variant="outline" size="sm" onClick={onClose} disabled={formBusy}>
            Cancel
          </AppButton>
          <AppButton
            type="button"
            size="sm"
            onClick={handleSubmit}
            disabled={formBusy || captchaLoading || !session}
          >
            {formBusy ? "Fetching…" : "Fetch & save"}
          </AppButton>
        </div>
      </div>
    </div>
  );
}

function SemesterEditorModal({ initial, busy, error, onClose, onSave }) {
  const [fullName, setFullName] = useState(initial.fullName);
  const [usn, setUsn] = useState(initial.usn);
  const [semester, setSemester] = useState(initial.semester);
  const [collegeCode, setCollegeCode] = useState(initial.collegeCode);
  const [branchCode, setBranchCode] = useState(initial.branchCode);
  const [branchName, setBranchName] = useState(initial.branchName);
  const [schemeLabel, setSchemeLabel] = useState(initial.schemeLabel);
  const [examSession, setExamSession] = useState(initial.examSession);
  const [subjects, setSubjects] = useState(initial.subjects);

  const sgpaPreview = useMemo(() => previewSgpa(subjects), [subjects]);

  return (
    <div className="vtu-results__modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="vtu-results__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vtu-result-editor-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="vtu-results__modal-head">
          <div>
            <h2 id="vtu-result-editor-title">Add semester result</h2>
            <p>Marksheet grades · SGPA/CGPA auto-calculate</p>
          </div>
          <button type="button" className="vtu-results__modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="vtu-results__modal-body">
          {error ? <Banner variant="error">{error}</Banner> : null}

          <div className="vtu-results__grid-4">
            <div className="vtu-results__field">
              <label htmlFor="vr-name">Student name</label>
              <input
                id="vr-name"
                className="vtu-results__input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="As on marksheet"
              />
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-usn">USN</label>
              <input
                id="vr-usn"
                className="vtu-results__input vtu-results__input--usn"
                value={usn}
                onChange={(event) => setUsn(normalizeUsnInput(event.target.value))}
                placeholder="1VE21CS042"
              />
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-sem">Semester</label>
              <select
                id="vr-sem"
                className="vtu-results__select"
                value={semester}
                onChange={(event) => setSemester(Number(event.target.value))}
              >
                {SEMESTER_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    Sem {value}
                  </option>
                ))}
              </select>
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-session">Exam session</label>
              <input
                id="vr-session"
                className="vtu-results__input"
                value={examSession}
                onChange={(event) => setExamSession(event.target.value)}
                placeholder="Jun/Jul 2025"
              />
            </div>
          </div>

          <div className="vtu-results__grid-3">
            <div className="vtu-results__field">
              <label htmlFor="vr-college">College</label>
              <input
                id="vr-college"
                className="vtu-results__input vtu-results__input--usn"
                value={collegeCode}
                onChange={(event) => setCollegeCode(normalizeUsnInput(event.target.value).slice(0, 4))}
                placeholder="1VE"
              />
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-branch">Branch</label>
              <input
                id="vr-branch"
                className="vtu-results__input vtu-results__input--usn"
                value={branchCode}
                onChange={(event) => setBranchCode(normalizeUsnInput(event.target.value).slice(0, 4))}
                placeholder="CS"
              />
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-branch-name">Branch name</label>
              <input
                id="vr-branch-name"
                className="vtu-results__input"
                value={branchName}
                onChange={(event) => setBranchName(event.target.value)}
                placeholder="Computer Science"
              />
            </div>
            <div className="vtu-results__field">
              <label htmlFor="vr-scheme">Scheme</label>
              <input
                id="vr-scheme"
                className="vtu-results__input"
                value={schemeLabel}
                onChange={(event) => setSchemeLabel(event.target.value)}
                placeholder="2022 Scheme"
              />
            </div>
          </div>

          <div className="vtu-results__subject-editor">
            <div className="vtu-results__subject-editor-head">
              <strong>Subjects</strong>
              <p className="vtu-results__preview">
                SGPA {sgpaPreview == null ? "—" : formatCgpa(sgpaPreview)}
              </p>
            </div>

            <div className="vtu-results__subject-cols" aria-hidden="true">
              <span>Code</span>
              <span>Name</span>
              <span>Cr</span>
              <span>Grade</span>
              <span />
            </div>

            {subjects.map((row, index) => (
              <div key={`subject-${index}`} className="vtu-results__subject-editor-grid">
                <div className="vtu-results__field">
                  <label>Code</label>
                  <input
                    className="vtu-results__input vtu-results__input--usn"
                    value={row.subject_code}
                    onChange={(event) => {
                      const next = [...subjects];
                      next[index] = {
                        ...next[index],
                        subject_code: normalizeUsnInput(event.target.value),
                      };
                      setSubjects(next);
                    }}
                    placeholder="21CS61"
                    aria-label={`Subject ${index + 1} code`}
                  />
                </div>
                <div className="vtu-results__field">
                  <label>Name</label>
                  <input
                    className="vtu-results__input"
                    value={row.subject_name}
                    onChange={(event) => {
                      const next = [...subjects];
                      next[index] = { ...next[index], subject_name: event.target.value };
                      setSubjects(next);
                    }}
                    placeholder="Machine Learning"
                    aria-label={`Subject ${index + 1} name`}
                  />
                </div>
                <div className="vtu-results__field">
                  <label>Credits</label>
                  <input
                    className="vtu-results__input"
                    type="number"
                    min="0"
                    max="20"
                    step="0.5"
                    value={row.credits}
                    onChange={(event) => {
                      const next = [...subjects];
                      next[index] = { ...next[index], credits: event.target.value };
                      setSubjects(next);
                    }}
                    aria-label={`Subject ${index + 1} credits`}
                  />
                </div>
                <div className="vtu-results__field">
                  <label>Grade</label>
                  <select
                    className="vtu-results__select"
                    value={row.grade}
                    onChange={(event) => {
                      const next = [...subjects];
                      next[index] = { ...next[index], grade: event.target.value };
                      setSubjects(next);
                    }}
                    aria-label={`Subject ${index + 1} grade`}
                  >
                    {VTU_GRADES.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="vtu-results__icon-btn"
                  disabled={subjects.length <= 1}
                  onClick={() => setSubjects((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Remove subject ${index + 1}`}
                  title="Remove"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="vtu-results__modal-actions">
          <AppButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setSubjects((current) => [...current, emptySubjectRow()])}
          >
            + Subject
          </AppButton>
          <div className="vtu-results__modal-actions-right">
            <AppButton type="button" variant="outline" size="sm" onClick={onClose} disabled={busy}>
              Cancel
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              onClick={() =>
                onSave({
                  fullName,
                  usn,
                  semester,
                  collegeCode,
                  branchCode,
                  branchName,
                  schemeLabel,
                  examSession,
                  subjects,
                })
              }
              disabled={busy}
            >
              {busy ? "Saving…" : "Save"}
            </AppButton>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function VtuResultsPage() {
  const { profile } = useAuth();
  const { data: myUsn } = useGetMyResultUsnQuery();
  const [upsertSemester, upsertState] = useUpsertMyResultSemesterMutation();

  const [usnDraft, setUsnDraft] = useState("");
  const [lookupUsn, setLookupUsn] = useState(null);
  const [semesterOverride, setSemesterOverride] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [fetchOpen, setFetchOpen] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [banner, setBanner] = useState("");

  // Warm the Edge isolate so the first captcha open is less flaky after idle.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await invokeAuthenticatedEdgeFunction(
          "fetch-vtu-result",
          { body: { action: "list_exams" } },
          { retries: 1, delayMs: 400 },
        );
      } catch {
        // Best-effort warmup only.
      }
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeLookupUsn = lookupUsn || myUsn || null;
  const usnInput = usnDraft || myUsn || "";

  const {
    data: result,
    isLoading,
    isFetching,
    isError,
    error,
  } = useLookupStudentResultQuery(activeLookupUsn, {
    skip: !activeLookupUsn,
  });

  const loading = isLoading || isFetching;

  const preferredSemester =
    result?.active_semester ??
    result?.semesters?.[result.semesters.length - 1]?.semester ??
    null;
  const activeSemester = semesterOverride ?? preferredSemester;

  const activeSemRow = useMemo(() => {
    if (!result?.semesters?.length) return null;
    return (
      result.semesters.find((row) => Number(row.semester) === Number(activeSemester)) ??
      result.semesters[result.semesters.length - 1]
    );
  }, [result, activeSemester]);

  const missingSemesters = useMemo(() => {
    const have = new Set((result?.semesters ?? []).map((row) => Number(row.semester)));
    return SEMESTER_OPTIONS.filter((sem) => !have.has(sem));
  }, [result]);

  const editorInitial = useMemo(() => {
    const nextSem = missingSemesters[0] ?? activeSemester ?? profile?.current_sem ?? 1;
    const collegeFromUsn = normalizeUsnInput(usnInput).slice(0, 3);
    const branchFromUsn = normalizeUsnInput(usnInput).slice(5, 7);
    return {
      fullName: result?.profile?.full_name || profile?.full_name || "",
      usn: result?.profile?.usn || usnInput || myUsn || "",
      semester: nextSem,
      collegeCode: result?.profile?.college_code || collegeFromUsn,
      branchCode: result?.profile?.branch_code || branchFromUsn,
      branchName: result?.profile?.branch_name || "",
      schemeLabel: result?.profile?.scheme_label || "",
      examSession: "",
      subjects: [emptySubjectRow(), emptySubjectRow(), emptySubjectRow()],
    };
  }, [result, missingSemesters, activeSemester, profile, usnInput, myUsn]);

  function handleSearch(event) {
    event?.preventDefault?.();
    setBanner("");
    const usn = normalizeUsnInput(usnInput);
    if (!isValidUsn(usn)) {
      setBanner("Enter a valid USN like 1VE21CS042.");
      return;
    }
    setSemesterOverride(null);
    setLookupUsn(usn);
    setUsnDraft(usn);
  }

  function handleFetchedFromVtu(data) {
    const savedUsn = data?.result?.profile?.usn || data?.parsed?.usn || normalizeUsnInput(usnInput);
    const semCount = data?.parsed?.semesters?.length ?? 0;
    setUsnDraft(savedUsn);
    setLookupUsn(savedUsn);
    setSemesterOverride(data?.parsed?.semesters?.[0]?.semester ?? null);
    setFetchOpen(false);
    setBanner(
      semCount > 1
        ? `Imported ${semCount} semesters from VTU. Review credits if SGPA looks off.`
        : "Imported from VTU. Review credits if SGPA looks off, then share your USN with classmates.",
    );
  }

  async function handleSaveSemester(payload) {
    setEditorError("");
    if (!isValidUsn(payload.usn)) {
      setEditorError("USN must look like 1VE21CS042.");
      return;
    }
    if (!payload.fullName?.trim()) {
      setEditorError("Enter the student name.");
      return;
    }

    const subjects = payload.subjects
      .map((row) => ({
        subject_code: normalizeUsnInput(row.subject_code),
        subject_name: String(row.subject_name ?? "").trim(),
        credits: Number(row.credits),
        grade: String(row.grade ?? "").toUpperCase(),
      }))
      .filter((row) => row.subject_code && row.subject_name);

    if (!subjects.length) {
      setEditorError("Add at least one subject with code, name, credits, and grade.");
      return;
    }

    try {
      const saved = await upsertSemester({
        usn: payload.usn,
        fullName: payload.fullName.trim(),
        semester: payload.semester,
        subjects,
        collegeCode: payload.collegeCode,
        collegeName: payload.collegeCode,
        branchCode: payload.branchCode,
        branchName: payload.branchName,
        schemeLabel: payload.schemeLabel,
        examSession: payload.examSession,
      }).unwrap();
      const savedUsn = saved.profile?.usn || payload.usn;
      setUsnDraft(savedUsn);
      setLookupUsn(savedUsn);
      setSemesterOverride(payload.semester);
      setEditorOpen(false);
      setBanner("Semester saved. Peer ranks update as more classmates add results.");
    } catch (saveError) {
      setEditorError(saveError?.message || "Could not save this semester.");
    }
  }

  const rank = result?.rank ?? {};
  const cohortSize = Number(rank.cohort_size ?? 0);

  return (
    <div className={`vtu-results ${PAGE_SHELL}`}>
      <div className="dashboard-overview">
        <section className="dashboard-hub vtu-results__hub" aria-label="VTU results">
          <div className="vtu-results__sticky">
            <header className="dashboard-hub__intro vtu-results__intro">
              <span className="dashboard-hub__badge">VTU marksheet</span>
            </header>

            <form className="vtu-results__form" onSubmit={handleSearch}>
              <div className="vtu-results__field">
                <label htmlFor="vtu-usn-search">University Seat Number</label>
                <input
                  id="vtu-usn-search"
                  className="vtu-results__input vtu-results__input--usn"
                  value={usnInput}
                  onChange={(event) => setUsnDraft(normalizeUsnInput(event.target.value))}
                  placeholder="1VE21CS042"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <AppButton type="submit" size="sm" disabled={loading}>
                {loading ? "Searching…" : "Show result"}
              </AppButton>
              <AppButton type="button" size="sm" variant="secondary" onClick={() => setFetchOpen(true)}>
                Fetch from VTU
              </AppButton>
            </form>
          </div>

          <div className="vtu-results__body">
            {banner ? (
              <div className="vtu-results__banner">
                <Banner variant="success">{banner}</Banner>
              </div>
            ) : null}

            {isError ? <Banner variant="error">{error?.message || "Lookup failed."}</Banner> : null}

            {loading && !result ? (
              <div className="dashboard-hub__loading">
                <Loader label="Loading result…" />
              </div>
            ) : null}

            {result && !result.found ? (
              <div className="vtu-results__empty">
                <h2>No result for {result.usn || usnInput} yet</h2>
                <p>
                  Fetch it from the official VTU portal (captcha required), or add a semester from your
                  marksheet.
                </p>
                <div className="vtu-results__empty-actions">
                  <AppButton type="button" size="sm" onClick={() => setFetchOpen(true)}>
                    Fetch from VTU
                  </AppButton>
                  <AppButton type="button" size="sm" variant="secondary" onClick={() => setEditorOpen(true)}>
                    Add manually
                  </AppButton>
                </div>
              </div>
            ) : null}

            {result?.found && result.profile ? (
              <article className="vtu-results__card">
                {result.semesters.length ? (
                  <div className="vtu-results__tabs" role="tablist" aria-label="Semesters">
                    {result.semesters.map((row) => {
                      const isActive = Number(row.semester) === Number(activeSemRow?.semester);
                      return (
                        <button
                          key={row.id ?? row.semester}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={`vtu-results__tab${isActive ? " vtu-results__tab--active" : " vtu-results__tab--done"}`}
                          onClick={() => setSemesterOverride(row.semester)}
                        >
                          Sem {row.semester}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="vtu-results__sheet">
                  <header className="vtu-results__sheet-head">
                    <p className="vtu-results__sheet-uni">Visvesvaraya Technological University</p>
                    <p className="vtu-results__sheet-place">Belagavi, Karnataka</p>
                    <h2 className="vtu-results__sheet-title">Provisional Grade Card</h2>
                    <p className="vtu-results__sheet-stamp">Generated through Smart Score</p>
                  </header>

                  <dl className="vtu-results__particulars">
                    <div className="vtu-results__particulars-row vtu-results__particulars-row--name">
                      <dt>Student Name</dt>
                      <dd>{result.profile.full_name || "—"}</dd>
                    </div>
                    <div className="vtu-results__particulars-row">
                      <dt>USN</dt>
                      <dd className="vtu-results__particulars-usn">{result.profile.usn || "—"}</dd>
                    </div>
                    <div className="vtu-results__particulars-row">
                      <dt>College</dt>
                      <dd>
                        {[result.profile.college_code, result.profile.college_name]
                          .filter(Boolean)
                          .join(" — ") || "—"}
                      </dd>
                    </div>
                    <div className="vtu-results__particulars-row">
                      <dt>Branch</dt>
                      <dd>
                        {[result.profile.branch_code, result.profile.branch_name]
                          .filter(Boolean)
                          .join(" — ") || "—"}
                      </dd>
                    </div>
                    <div className="vtu-results__particulars-row">
                      <dt>Scheme</dt>
                      <dd>{result.profile.scheme_label || "—"}</dd>
                    </div>
                    <div className="vtu-results__particulars-row">
                      <dt>Semester</dt>
                      <dd>{activeSemRow?.semester ?? result.active_semester ?? "—"}</dd>
                    </div>
                    <div className="vtu-results__particulars-row vtu-results__particulars-row--wide">
                      <dt>Exam Session</dt>
                      <dd>{activeSemRow?.exam_session || "—"}</dd>
                    </div>
                  </dl>

                  <div className="vtu-results__mark-wrap">
                    <table className="vtu-results__mark-table">
                      <caption className="vtu-results__mark-caption">
                        Semester {activeSemRow?.semester ?? "—"} · Subject-wise grades
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Sl.</th>
                          <th scope="col">Subject Code</th>
                          <th scope="col">Subject Name</th>
                          <th scope="col">Credits</th>
                          <th scope="col">Grade</th>
                          <th scope="col">GP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeSemRow?.subjects ?? []).map((subject, index) => {
                          const gp = gradePointsFor(subject.grade, subject.grade_points);
                          return (
                            <tr key={subject.id ?? `${subject.subject_code}-${index}`}>
                              <td>{index + 1}</td>
                              <td className="vtu-results__mark-code">{subject.subject_code}</td>
                              <td className="vtu-results__mark-name">{subject.subject_name}</td>
                              <td>{subject.credits}</td>
                              <td>
                                <span
                                  className={`vtu-results__grade vtu-results__grade--${gradeTone(subject.grade)}`}
                                >
                                  {subject.grade}
                                </span>
                              </td>
                              <td>{formatGradePoints(gp)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {!activeSemRow?.subjects?.length ? (
                      <p className="vtu-results__mark-empty">No subjects for this semester yet.</p>
                    ) : null}
                  </div>

                  <div className="vtu-results__sheet-summary">
                    <div>
                      <span className="vtu-results__sheet-summary-label">Total Credits</span>
                      <strong>
                        {activeSemRow?.total_credits != null
                          ? activeSemRow.total_credits
                          : (activeSemRow?.subjects ?? []).reduce(
                              (sum, row) => sum + (Number(row.credits) || 0),
                              0,
                            ) || "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="vtu-results__sheet-summary-label">SGPA</span>
                      <strong>{formatCgpa(activeSemRow?.sgpa ?? result.active_sgpa)}</strong>
                    </div>
                    <div>
                      <span className="vtu-results__sheet-summary-label">CGPA</span>
                      <strong>{formatCgpa(result.profile.cgpa)}</strong>
                    </div>
                    <div>
                      <span className="vtu-results__sheet-summary-label">Result</span>
                      <strong
                        className={
                          Number(result.profile.backlog_count ?? 0) > 0
                            ? "vtu-results__result--fail"
                            : "vtu-results__result--pass"
                        }
                      >
                        {Number(result.profile.backlog_count ?? 0) > 0 ? "FAIL" : "PASS"}
                        <span className="vtu-results__result-backlogs">
                          · {Number(result.profile.backlog_count ?? 0)} backlog
                          {Number(result.profile.backlog_count ?? 0) === 1 ? "" : "s"}
                        </span>
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="vtu-results__actions">
                  {result.can_edit ? (
                    <>
                      <AppButton type="button" size="sm" variant="secondary" onClick={() => setFetchOpen(true)}>
                        Fetch from VTU
                      </AppButton>
                      <AppButton type="button" size="sm" variant="secondary" onClick={() => setEditorOpen(true)}>
                        {missingSemesters[0]
                          ? `Add Sem ${missingSemesters[0]} result`
                          : "Update a semester"}
                      </AppButton>
                    </>
                  ) : (
                    <AppButton type="button" size="sm" variant="secondary" disabled>
                      View only
                    </AppButton>
                  )}
                  <AppButton
                    type="button"
                    size="sm"
                    onClick={() => downloadVtuResultPdf(result, activeSemRow?.semester)}
                    disabled={!activeSemRow}
                  >
                    Download PDF
                  </AppButton>
                </div>

                <p className="vtu-results__note">
                  Generated through Smart Score from saved or fetched marksheet data. This is not an
                  official VTU portal document.
                  {cohortSize > 0
                    ? ` Peer ranks (when available) use ${cohortSize} classmates who saved Sem ${activeSemRow?.semester} results with the same college + branch.`
                    : ""}
                </p>
              </article>
            ) : null}

            {!loading && !result && !isError && !activeLookupUsn ? (
              <div className="vtu-results__empty">
                <h2>Search a USN to begin</h2>
                <p>Fetch from VTU or add your marksheet so you can reopen it anytime.</p>
                <div className="vtu-results__empty-actions">
                  <AppButton type="button" size="sm" onClick={() => setFetchOpen(true)}>
                    Fetch from VTU
                  </AppButton>
                  <AppButton type="button" size="sm" variant="secondary" onClick={() => setEditorOpen(true)}>
                    Add manually
                  </AppButton>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {editorOpen ? (
        <SemesterEditorModal
          key={`${editorInitial.usn}-${editorInitial.semester}-${editorOpen}`}
          initial={editorInitial}
          busy={upsertState.isLoading}
          error={editorError}
          onClose={() => {
            setEditorOpen(false);
            setEditorError("");
          }}
          onSave={handleSaveSemester}
        />
      ) : null}

      {fetchOpen ? (
        <FetchFromVtuModal
          initialUsn={normalizeUsnInput(usnInput) || myUsn || ""}
          onClose={() => setFetchOpen(false)}
          onSaved={handleFetchedFromVtu}
        />
      ) : null}
    </div>
  );
}
