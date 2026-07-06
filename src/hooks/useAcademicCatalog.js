import { useCallback, useEffect, useState } from "react";
import { supabase } from "../utils/supabase";
import { filterByQuery } from "../utils/collegeFormUtils";

/** Shared university → program → branch option loaders for details forms. */
export default function useAcademicCatalog(universityId, programId) {
  const [universities, setUniversities] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [branches, setBranches] = useState([]);
  const [universitiesLoading, setUniversitiesLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadUniversities() {
      const { data, error } = await supabase
        .from("university")
        .select("id, name, short_name")
        .eq("is_active", true)
        .order("name");

      if (!mounted) return;
      if (error) setCatalogError(error.message);
      else setUniversities(data ?? []);
      setUniversitiesLoading(false);
    }

    loadUniversities();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!universityId) {
      setPrograms([]);
      return undefined;
    }

    let mounted = true;
    supabase
      .from("program")
      .select("id, name, code")
      .eq("university_id", universityId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) setCatalogError(error.message);
        else setPrograms(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [universityId]);

  useEffect(() => {
    if (!programId) {
      setBranches([]);
      return undefined;
    }

    let mounted = true;
    supabase
      .from("branch")
      .select("id, name, code")
      .eq("program_id", programId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) setCatalogError(error.message);
        else setBranches(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, [programId]);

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

  return {
    fetchUniversityOptions,
    fetchProgramOptions,
    fetchBranchOptions,
    universitiesLoading,
    catalogError,
    setCatalogError,
  };
}
