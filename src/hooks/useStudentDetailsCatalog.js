import { useCallback, useState } from "react";
import { supabase } from "../utils/supabase";
import { SEMESTER_OPTIONS, filterByQuery } from "../utils/collegeFormUtils";
import useAcademicCatalog from "./useAcademicCatalog";

export default function useStudentDetailsCatalog() {
  const [universityId, setUniversityId] = useState("");
  const [programId, setProgramId] = useState("");

  const {
    fetchUniversityOptions,
    fetchProgramOptions,
    fetchBranchOptions,
    universitiesLoading,
    catalogError,
    setCatalogError,
  } = useAcademicCatalog(universityId, programId);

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

    const { data, error } = await request;
    if (error) {
      setCatalogError(error.message);
      return [];
    }
    return data ?? [];
  }, [setCatalogError]);

  const fetchSemesterOptions = useCallback(
    async (query) => filterByQuery(SEMESTER_OPTIONS, query, ["label"]),
    [],
  );

  const handleUniversityChange = useCallback((university) => {
    setUniversityId(university?.id ?? "");
    setProgramId("");
    return university;
  }, []);

  const handleProgramChange = useCallback((program) => {
    setProgramId(program?.id ?? "");
    return program;
  }, []);

  const initCatalogFromProfile = useCallback((profile) => {
    setUniversityId(profile.university_id ?? "");
    setProgramId(profile.program_id ?? "");
  }, []);

  return {
    loadingCatalog: universitiesLoading,
    catalogError,
    setCatalogError,
    fetchColleges,
    fetchUniversityOptions,
    fetchProgramOptions,
    fetchBranchOptions,
    fetchSemesterOptions,
    handleUniversityChange,
    handleProgramChange,
    initCatalogFromProfile,
    universityId,
    programId,
  };
}
