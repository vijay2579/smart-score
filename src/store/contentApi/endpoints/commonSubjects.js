import { supabase } from "../../../utils/supabase";

// Admin controls for common subjects (v2-common-subjects).
// A common subject is ONE `subject` row; `subject_branch` records every
// branch that teaches it. Manual memberships are managed through the
// admin-checked RPC admin_set_subject_manual_branches, and duplicate
// per-branch subjects are merged through admin_merge_subjects — see
// supabase/migrations/20261219041032_v2_common_subject_membership_admin.sql.

const SUBJECT_SELECT =
  "id,canonical_name,full_name,branch_id,is_active," +
  "branch:branch_id(id,name,code)," +
  "subject_alias(id,code,full_name,semester,scheme:scheme_id(id,name,year_start))," +
  "subject_branch(branch_id,source,branch:branch_id(id,name,code))";

function sortSubjects(rows) {
  return [...rows].sort((a, b) => (a.full_name || a.canonical_name || "").localeCompare(b.full_name || b.canonical_name || ""));
}

export function buildCommonSubjectEndpoints(builder) {
  return {
    // Active (non-pseudo "common") branches of a program, used to pick
    // which branch's subject list to view and to tick "Also taught in".
    getAdminProgramBranches: builder.query({
      async queryFn(programId) {
        if (!programId) return { data: [] };
        const { data, error } = await supabase.from("branch")
          .select("id,name,code,program_id,is_common")
          .eq("program_id", programId)
          .eq("is_active", true)
          .order("name");
        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    // Subjects of a program, with aliases and branch memberships. When
    // branchId is given, only subjects taught in that branch (primary
    // branch or subject_branch membership) are returned.
    getAdminCommonSubjects: builder.query({
      async queryFn({ programId, branchId = "", semester = "", search = "" }) {
        if (!programId) return { data: [] };
        const { data, error } = await supabase.from("subject")
          .select(SUBJECT_SELECT)
          .eq("program_id", programId)
          .eq("is_active", true)
          .order("full_name")
          .limit(5000);
        if (error) return { error };

        const term = search.trim().toLowerCase();
        const rows = (data ?? [])
          .map((subject) => ({
            ...subject,
            branch_ids: [...new Set([subject.branch_id, ...(subject.subject_branch ?? []).map((m) => m.branch_id)].filter(Boolean))],
          }))
          .filter((subject) => !branchId || subject.branch_ids.includes(branchId))
          .filter((subject) => {
            if (!term) return true;
            return (subject.full_name || "").toLowerCase().includes(term)
              || (subject.canonical_name || "").toLowerCase().includes(term)
              || (subject.subject_alias ?? []).some((alias) => (alias.code || "").toLowerCase().includes(term));
          })
          .map((subject) => {
            const aliases = (subject.subject_alias ?? []).slice().sort((a, b) => {
              const byScheme = (b.scheme?.year_start ?? 0) - (a.scheme?.year_start ?? 0);
              return byScheme || (a.code || "").localeCompare(b.code || "");
            });
            return {
              ...subject,
              subject_alias: aliases,
              shared_in_semester: !semester || aliases.some((alias) => Math.ceil(Number(alias.semester) / 2) === Number(semester)),
            };
          })
          .filter((subject) => !semester || subject.shared_in_semester);
        return { data: sortSubjects(rows) };
      },
      providesTags: ["AdminCommonSubjects"],
    }),

    saveAdminSubjectBranches: builder.mutation({
      async queryFn({ subjectId, branchIds }) {
        const { data, error } = await supabase.rpc("admin_set_subject_manual_branches", {
          p_subject_id: subjectId,
          p_branch_ids: branchIds,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: ["AdminCommonSubjects", "PaperContribution", "SubjectCatalog"],
    }),

    mergeAdminSubjects: builder.mutation({
      async queryFn({ targetId, sourceIds }) {
        const { data, error } = await supabase.rpc("admin_merge_subjects", {
          p_target: targetId,
          p_sources: sourceIds,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: ["AdminCommonSubjects", "PaperContribution", "SubjectCatalog"],
    }),
  };
}
