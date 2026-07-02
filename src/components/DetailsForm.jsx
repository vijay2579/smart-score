import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../utils/supabase";
import { useAuth } from "../hooks/useAuth";
import { isDetailsComplete } from "../lib/auth";
import { ROUTES } from "../routes/paths";
import { BANNER_ERROR, BTN_PRIMARY, FORM_INPUT, FORM_LABEL } from "../styles/ui";
import "../styles/component/DetailsForm.scss";

const SEMESTERS = Array.from({ length: 8 }, (_, i) => i + 1);

// Collected once, right after a student's first successful login.
// University -> Program -> Branch are cascading (each scoped to the
// previous pick, matching the FK hierarchy); Semester and Phone are
// independent fields.
export default function DetailsForm() {
  const navigate = useNavigate();
  const { profile, saveStudentDetails, error, clearError } = useAuth();

  const [universities, setUniversities] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [branches, setBranches] = useState([]);

  const [universityId, setUniversityId] = useState("");
  const [programId, setProgramId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [currentSem, setCurrentSem] = useState("");
  const [phone, setPhone] = useState("");

  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  // Already completed (e.g. navigated here manually) -> skip straight
  // to the dashboard.
  useEffect(() => {
    if (isDetailsComplete(profile)) {
      navigate(ROUTES.dashboard, { replace: true });
    }
  }, [profile, navigate]);

  useEffect(() => {
    let mounted = true;

    async function loadUniversities() {
      const { data, error: fetchError } = await supabase
        .from("university")
        .select("id, name, short_name")
        .eq("is_active", true)
        .order("name");

      if (!mounted) return;
      if (fetchError) {
        setLocalError(fetchError.message);
      } else {
        setUniversities(data ?? []);
      }
      setLoadingCatalog(false);
    }

    loadUniversities();
    return () => {
      mounted = false;
    };
  }, []);

  function handleUniversityChange(nextUniversityId) {
    setUniversityId(nextUniversityId);
    setProgramId("");
    setPrograms([]);
    setBranchId("");
    setBranches([]);
  }

  function handleProgramChange(nextProgramId) {
    setProgramId(nextProgramId);
    setBranchId("");
    setBranches([]);
  }

  useEffect(() => {
    if (!universityId) return;

    let mounted = true;
    supabase
      .from("program")
      .select("id, name, code")
      .eq("university_id", universityId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: fetchError }) => {
        if (!mounted) return;
        if (fetchError) setLocalError(fetchError.message);
        else setPrograms(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [universityId]);

  useEffect(() => {
    if (!programId) return;

    let mounted = true;
    supabase
      .from("branch")
      .select("id, name, code")
      .eq("program_id", programId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: fetchError }) => {
        if (!mounted) return;
        if (fetchError) setLocalError(fetchError.message);
        else setBranches(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [programId]);

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setLocalError("");

    if (!universityId || !programId || !branchId || !currentSem || !phone) {
      setLocalError("Please fill in every field.");
      return;
    }

    setSubmitting(true);
    try {
      await saveStudentDetails({
        universityId,
        programId,
        branchId,
        currentSem: Number(currentSem),
        phone: phone.trim(),
      });
      navigate(ROUTES.dashboard, { replace: true });
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  if (loadingCatalog) {
    return (
      <div className="flex min-h-[12rem] items-center justify-center text-slate-500">
        Loading…
      </div>
    );
  }

  return (
    <form className="details-form space-y-4" onSubmit={handleSubmit}>
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Tell us about you
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          This helps us show the right question papers for your course.
        </p>
      </div>

      {displayError && <div className={BANNER_ERROR}>{displayError}</div>}

      <label className={FORM_LABEL}>
        University
        <select
          value={universityId}
          onChange={(e) => handleUniversityChange(e.target.value)}
          required
          className={`${FORM_INPUT} mt-1.5`}
        >
          <option value="" disabled>
            Select university
          </option>
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>

      <label className={FORM_LABEL}>
        Program
        <select
          value={programId}
          onChange={(e) => handleProgramChange(e.target.value)}
          disabled={!universityId}
          required
          className={`${FORM_INPUT} mt-1.5`}
        >
          <option value="" disabled>
            Select program
          </option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className={FORM_LABEL}>
        Branch
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          disabled={!programId}
          required
          className={`${FORM_INPUT} mt-1.5`}
        >
          <option value="" disabled>
            Select branch
          </option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>

      <label className={FORM_LABEL}>
        Current semester
        <select
          value={currentSem}
          onChange={(e) => setCurrentSem(e.target.value)}
          required
          className={`${FORM_INPUT} mt-1.5`}
        >
          <option value="" disabled>
            Select semester
          </option>
          {SEMESTERS.map((sem) => (
            <option key={sem} value={sem}>
              Semester {sem}
            </option>
          ))}
        </select>
      </label>

      <label className={FORM_LABEL}>
        Phone number
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="9876543210"
          autoComplete="tel"
          pattern="[0-9]{10}"
          title="10-digit phone number"
          required
          className={`${FORM_INPUT} mt-1.5`}
        />
      </label>

      <button type="submit" className={BTN_PRIMARY} disabled={submitting}>
        {submitting ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
