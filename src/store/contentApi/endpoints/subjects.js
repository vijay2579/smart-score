import { supabase } from "../../../utils/supabase";

export function buildSubjectEndpoints(builder) {
  return {
    // ── Subject picker options ───────────────────────────────────
    // Subjects are searched directly off the canonical `subject` table,
    // scoped to the student's branch — no scheme/semester resolution
    // needed here, since questions/topics are tracked at the subject
    // level regardless of which scheme or semester a paper came from.
    getSubjectOptions: builder.query({
      async queryFn({ branchId, search = "" }) {
        if (!branchId) return { data: [] };

        // Note: only one `.or()` can safely be chained per request — repeated
        // `.or()` calls append duplicate `or` query params that don't
        // reliably AND-combine in PostgREST. `is_active` is always
        // explicitly set on real rows, so a plain `.eq()` covers it and
        // leaves the single `.or()` free for the canonical/full name search.
        let request = supabase
          .from("subject")
          .select("id, canonical_name, full_name, branch_id")
          .eq("branch_id", branchId)
          .eq("is_active", true)
          .order("canonical_name", { ascending: true })
          .limit(50);

        const trimmed = search.trim();
        if (trimmed) {
          const escaped = trimmed.replace(/[%_,]/g, "\\$&");
          request = request.or(`canonical_name.ilike.%${escaped}%,full_name.ilike.%${escaped}%`);
        }

        const { data, error } = await request;
        if (error) return { error };
        return { data: data ?? [] };
      },
    }),
  };
}
