import { supabase } from "../../../utils/supabase";

// Official VTU course syllabi (2022 and 2025 schemes), extracted from the
// PDFs published on vtu.ac.in/b-e-scheme-syllabus. Students pick their
// course and the module text is loaded into the syllabus search box.
// `content` is a large text column, so the list query never selects it.
export function buildVtuSyllabusEndpoints(builder) {
  return {
    getVtuSyllabusList: builder.query({
      async queryFn(scheme) {
        const { data, error } = await supabase
          .from("vtu_syllabus")
          .select("id, scheme, code, title, semester, branches")
          .eq("scheme", Number(scheme))
          .order("semester", { ascending: true })
          .order("code", { ascending: true })
          .range(0, 2999); // PostgREST caps at 1000 rows per request by default
        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    getVtuSyllabusContent: builder.query({
      async queryFn(id) {
        const { data, error } = await supabase
          .from("vtu_syllabus")
          .select("id, code, title, content")
          .eq("id", id)
          .maybeSingle();
        if (error) return { error };
        return { data };
      },
    }),
  };
}
