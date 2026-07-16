import { supabase } from "../../../utils/supabase";

export function buildSubjectEndpoints(builder) {
  return {
    // ── Subject picker options ───────────────────────────────────
    // Subjects are searched directly off the canonical `subject` table,
    // scoped to the student's branch — no scheme/semester resolution
    // needed here, since questions/topics are tracked at the subject
    // level regardless of which scheme or semester a paper came from.
    //
    // Subjects shared across every branch in a program (1st year:
    // Physics, Maths, C++, ...) live under a dedicated "common"
    // pseudo-branch (branch.is_common = true) rather than being
    // duplicated per real branch — see handle-paper-upload's COMMON
    // folder convention. So a student sees subjects from BOTH their
    // own branch_id AND any is_common branch under their program_id.
    getSubjectOptions: builder.query({
      async queryFn({ branchId, programId, search = "" }) {
        if (!branchId) return { data: [] };

        let branchIds = [branchId];
        if (programId) {
          const { data: commonBranches, error: commonBranchError } = await supabase
            .from("branch")
            .select("id")
            .eq("program_id", programId)
            .eq("is_common", true)
            .eq("is_active", true);
          if (commonBranchError) return { error: commonBranchError };
          const commonBranchIds = (commonBranches ?? []).map((row) => row.id);
          branchIds = [...new Set([branchId, ...commonBranchIds])];
        }

        // Note: only one `.or()` can safely be chained per request — repeated
        // `.or()` calls append duplicate `or` query params that don't
        // reliably AND-combine in PostgREST. `is_active` is always
        // explicitly set on real rows, so a plain `.eq()` covers it and
        // leaves the single `.or()` free for the canonical/full name search.
        let request = supabase
          .from("subject")
          .select("id, canonical_name, full_name, branch_id")
          .in("branch_id", branchIds)
          .eq("is_active", true)
          .order("full_name", { ascending: true })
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
