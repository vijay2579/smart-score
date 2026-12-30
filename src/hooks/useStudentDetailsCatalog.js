import { useCallback, useEffect, useState } from "react";
import { supabase } from "../utils/supabase";
import {
  SEMESTER_OPTIONS,
  collegeLabel,
  filterByQuery,
} from "../utils/collegeFormUtils";

export { collegeLabel };

// The app currently serves VTU B.E. only, so University and Program are
// fixed instead of being picked by the student. These ids must match the
// app_user column defaults set in the database.
export const DEFAULT_UNIVERSITY_ID = "3ab5faeb-746d-471e-a626-bfa79ce126b3";
export const DEFAULT_PROGRAM_ID = "a4f19e30-8dea-42ba-9f6c-8731daf3eae8";

export default function useStudentDetailsCatalog() {
  const [universities, setUniversities] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [branches, setBranches] = useState([]);
  const [universityId, setUniversityId] = useState(DEFAULT_UNIVERSITY_ID);
  const [programId, setProgramId] = useState(DEFAULT_PROGRAM_ID);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState("");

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
        setCatalogError(fetchError.message);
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
        if (fetchError) setCatalogError(fetchError.message);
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
      // is_common branches (e.g. "Common (1st Year)") are a pseudo-branch
      // used only to file shared subjects under — students never belong
      // to one directly, so exclude them from the pickable branch list.
      .select("id, name, code")
      .eq("program_id", programId)
      .eq("is_active", true)
      .eq("is_common", false)
      .order("name")
      .then(({ data, error: fetchError }) => {
        if (!mounted) return;
        if (fetchError) setCatalogError(fetchError.message);
        else setBranches(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [programId]);

  const fetchColleges = useCallback(async (query) => {
    let request = supabase
      .from("engineering_colleges")
      .select("id, canonical_name, short_name, city, kea_code")
      .order("canonical_name")
      .limit(20);

    const trimmed = query.trim();
    if (trimmed) {
      const escaped = trimmed.replace(/[%_,]/g, "\\$&");
      request = request.or(
        `canonical_name.ilike.%${escaped}%,short_name.ilike.%${escaped}%,city.ilike.%${escaped}%,kea_code.ilike.%${escaped}%`,
      );
    }

    const { data, error: fetchError } = await request;
    if (fetchError) {
      setCatalogError(fetchError.message);
      return [];
    }
    return data ?? [];
  }, []);

  const fetchUniversityOptions = useCallback(
    async (query) => filterByQuery(universities, query, ["name", "short_name"]),
    [universities],
  );

  const fetchProgramOptions = useCallback(
    async (query) => filterByQuery(programs, query, ["name", "code"]),
    [programs],
  );

  const fetchBranchOptions = useCallback(
    async (query) => filterByQuery(branches, query, ["name", "code"]),
    [branches],
  );

  const fetchSemesterOptions = useCallback(
    async (query) => filterByQuery(SEMESTER_OPTIONS, query, ["label"]),
    [],
  );

  function handleUniversityChange(university) {
    setUniversityId(university?.id || DEFAULT_UNIVERSITY_ID);
    setProgramId("");
    setPrograms([]);
    setBranches([]);
    return university;
  }

  function handleProgramChange(program) {
    setProgramId(program?.id ?? "");
    setBranches([]);
    return program;
  }

  const initCatalogFromProfileStable = useCallback((profile) => {
    setUniversityId(profile.university_id || DEFAULT_UNIVERSITY_ID);
    setProgramId(profile.program_id || DEFAULT_PROGRAM_ID);
  }, []);

  return {
    universities,
    programs,
    branches,
    universityId,
    programId,
    loadingCatalog,
    catalogError,
    setCatalogError,
    fetchColleges,
    fetchUniversityOptions,
    fetchProgramOptions,
    fetchBranchOptions,
    fetchSemesterOptions,
    handleUniversityChange,
    handleProgramChange,
    initCatalogFromProfile: initCatalogFromProfileStable,
  };
}
