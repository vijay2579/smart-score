import { useEffect, useMemo, useRef, useState } from "react";
import AppButton from "../components/core/AppButton";
import Banner from "../components/core/Banner";
import Loader from "../components/core/Loader";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import PaymentProcessingOverlay from "../components/core/PaymentProcessingOverlay";
import SearchableSelect from "../components/core/SearchableSelect";
import { PAGE_SHELL } from "../styles/ui";
import {
  useGetMyResultUsnQuery,
  useLookupStudentResultQuery,
  useStartVtuFetchSessionMutation,
  useSubmitVtuFetchResultMutation,
} from "../store/contentApi";
import { CloseIcon, DownloadIcon } from "../components/icons";
import {
  formatCgpa,
  formatGradePoints,
  gradePointsFor,
  gradeTone,
  isValidUsn,
  normalizeUsnInput,
} from "../utils/vtuResults";
import { downloadVtuResultPdf } from "../utils/vtuResultsPdf";
import { invokeAuthenticatedEdgeFunction } from "../utils/supabase";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/VtuResultsPage.scss";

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
            <SearchableSelect
              id="vr-fetch-exam"
              className="vtu-results__select"
              displayValue={exams.find((exam) => exam.path === examPath)?.label ?? ""}
              onChange={(option) => {
                if (option?.path) handleExamChange(option.path);
              }}
              options={exams}
              getOptionKey={(exam) => exam.id || exam.path}
              getOptionLabel={(exam) => exam.label}
              placeholder="Select exam portal…"
              disabled={formBusy || captchaLoading}
              selectionAsPlaceholder
              clearable={false}
              emptyListMessage="No exam portals found."
            />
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

export default function VtuResultsPage() {
  const { data: myUsn } = useGetMyResultUsnQuery();

  const [usnDraft, setUsnDraft] = useState("");
  const [preferSavedUsn, setPreferSavedUsn] = useState(true);
  const [lookupUsn, setLookupUsn] = useState(null);
  const [fetchOpen, setFetchOpen] = useState(false);
  const [awaitingLookup, setAwaitingLookup] = useState(false);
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

  const usnInput = preferSavedUsn ? usnDraft || myUsn || "" : usnDraft;
  const activeLookupUsn = lookupUsn || (preferSavedUsn ? myUsn || null : null);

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

  const activeSemRow = useMemo(() => {
    if (!result?.semesters?.length) return null;
    return (
      result.semesters.find((row) => Number(row.semester) === Number(preferredSemester)) ??
      result.semesters[result.semesters.length - 1]
    );
  }, [result, preferredSemester]);

  // After lookup: show DB result, or open VTU fetch when nothing is cached.
  useEffect(() => {
    if (!awaitingLookup || loading) return;
    if (isError) {
      setAwaitingLookup(false);
      return;
    }
    if (!result) return;
    setAwaitingLookup(false);
    if (!result.found) {
      setFetchOpen(true);
    }
  }, [awaitingLookup, loading, result, isError]);

  function handleUsnChange(event) {
    setPreferSavedUsn(false);
    setUsnDraft(normalizeUsnInput(event.target.value));
  }

  function handleClearUsn() {
    setPreferSavedUsn(false);
    setUsnDraft("");
    setLookupUsn(null);
    setAwaitingLookup(false);
    setFetchOpen(false);
    setBanner("");
  }

  function handleGetResult(event) {
    event?.preventDefault?.();
    setBanner("");
    const usn = normalizeUsnInput(usnInput);
    if (!isValidUsn(usn)) {
      setBanner("Enter a valid USN like 1VE21CS042.");
      return;
    }
    setPreferSavedUsn(false);
    setUsnDraft(usn);
    setLookupUsn(usn);
    setAwaitingLookup(true);
  }

  function handleFetchedFromVtu(data) {
    const savedUsn = data?.result?.profile?.usn || data?.parsed?.usn || normalizeUsnInput(usnInput);
    setPreferSavedUsn(false);
    setUsnDraft(savedUsn);
    setLookupUsn(savedUsn);
    setFetchOpen(false);
    setAwaitingLookup(false);
  }

  const showResult = Boolean(activeLookupUsn && result?.found && result.profile);
  const showLookupLoading = Boolean(activeLookupUsn && (loading || awaitingLookup) && !result?.found);

  return (
    <div className={`vtu-results ${PAGE_SHELL}`}>
      <div className="dashboard-overview">
        <AdSenseSlot placement="top" slotOrder={1} contextKey="vtu-results-top" />
        <section className="dashboard-hub vtu-results__hub" aria-label="VTU results">
          <div className="vtu-results__sticky">
            <form className="vtu-results__form" onSubmit={handleGetResult}>
              <div className="vtu-results__field vtu-results__field--usn">
                <label htmlFor="vtu-usn-search">USN</label>
                <div className="vtu-results__usn-input-wrap">
                  <input
                    id="vtu-usn-search"
                    className="vtu-results__input vtu-results__input--usn vtu-results__input--compact"
                    value={usnInput}
                    onChange={handleUsnChange}
                    placeholder="4JN25EC074"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={10}
                  />
                  {usnInput ? (
                    <button
                      type="button"
                      className="vtu-results__usn-clear"
                      onClick={handleClearUsn}
                      aria-label="Clear USN"
                      title="Clear USN"
                    >
                      <CloseIcon className="vtu-results__usn-clear-icon" strokeWidth={2.5} />
                    </button>
                  ) : null}
                </div>
              </div>
              <AppButton type="submit" size="sm" disabled={loading || awaitingLookup}>
                {loading || awaitingLookup ? "Getting…" : "Get result"}
              </AppButton>
              <button
                type="button"
                className="vtu-results__download-btn"
                onClick={() => downloadVtuResultPdf(result, activeSemRow?.semester)}
                disabled={!showResult || !activeSemRow}
                aria-label="Download PDF"
                title="Download PDF"
              >
                <DownloadIcon className="vtu-results__download-icon" />
              </button>
            </form>
          </div>

          <div className="vtu-results__body">
            {banner ? (
              <div className="vtu-results__banner">
                <Banner variant="success">{banner}</Banner>
              </div>
            ) : null}

            {activeLookupUsn && isError ? (
              <Banner variant="error">{error?.message || "Lookup failed."}</Banner>
            ) : null}

            {showLookupLoading ? (
              <div className="dashboard-hub__loading">
                <Loader label="Looking up result…" />
              </div>
            ) : null}

            {!showLookupLoading ? (
              <AdSenseSlot
                placement="infeed"
                slotOrder={2}
                contextKey={`vtu-results-mid:${activeLookupUsn || "idle"}`}
              />
            ) : null}

            {showResult ? (
              <article className="vtu-results__card">
                <div className="vtu-results__sheet">
                  <header className="vtu-results__sheet-head">
                    <p className="vtu-results__sheet-uni">Visvesvaraya Technological University</p>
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
              </article>
            ) : null}

            {!showLookupLoading && !showResult && !isError && !activeLookupUsn ? (
              <div className="vtu-results__empty">
                <h2>Enter a USN to begin</h2>
                <p>We’ll show a saved result if we have one, or open VTU fetch if not.</p>
              </div>
            ) : null}
          </div>
        </section>
        <StudentStudyNextBar mode="general" />
        <AdSenseSlot
          placement="bottom"
          slotOrder={3}
          contextKey={`vtu-results-bottom:${activeLookupUsn || "idle"}`}
        />
      </div>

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
