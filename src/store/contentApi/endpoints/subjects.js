import { supabase } from "../../../utils/supabase";
import { aggregateSemesterStats, buildDashboardTotals } from "../../../utils/dashboardOverview.js";

// Shared by getSubjectSemesterOptions/getSubjectOptions — a student sees
// subjects from BOTH their own branch_id AND any is_common branch under
// their program_id (1st year subjects shared across every branch in the
// program live under a dedicated "common" pseudo-branch rather than being
// duplicated per real branch — see handle-paper-upload's COMMON folder
// convention).
async function resolveBranchIds(branchId, programId) {
  let branchIds = [branchId];
  if (programId) {
    const { data: commonBranches, error } = await supabase
      .from("branch")
      .select("id")
      .eq("program_id", programId)
      .eq("is_common", true)
      .eq("is_active", true);
    if (error) return { error };
    const commonBranchIds = (commonBranches ?? []).map((row) => row.id);
    branchIds = [...new Set([branchId, ...commonBranchIds])];
  }
  return { branchIds };
}

export function buildSubjectEndpoints(builder) {
  return {
    // ── Available semesters for the semester-then-subject picker ──
    // Semester lives on subject_alias (not subject itself — a subject
    // can in principle have more than one alias across scheme years),
    // so this is a distinct-semesters-in-use query rather than a plain
    // column read. Used to populate the "Semester" dropdown with ONLY
    // semesters that actually have at least one subject, instead of a
    // generic 1–8 list that would mostly dead-end in "no subjects".
    getSubjectSemesterOptions: builder.query({
      async queryFn({ branchId, programId }) {
        if (!branchId) return { data: [] };

        // v2: subjects are linked to branches via subject_branch (a common
        // subject is ONE row shared by many branches), so ask the DB.
        const { data, error } = await supabase.rpc("get_subject_semester_options", {
          p_branch_id: branchId,
          p_program_id: programId ?? null,
        });
        if (error) return { error };

        const semesters = (data ?? [])
          .map((row) => Number(row.semester))
          .filter((n) => Number.isFinite(n));
        return { data: [...new Set(semesters)].sort((a, b) => a - b) };
      },
    }),

    // ── Subject picker options ───────────────────────────────────
    // Subjects are searched directly off the canonical `subject` table,
    // scoped to the student's branch. When `semester` is passed, only
    // subjects with a subject_alias in that semester are returned (an
    // inner join on subject_alias — see resolveBranchIds above for the
    // common-branch note). `semester` is also echoed back on each row
    // (from its alias) so the picker can re-derive which semester a
    // previously-picked subject belongs to.
    getSubjectOptions: builder.query({
      async queryFn({ branchId, programId, semester = null, search = "" }) {
        if (!branchId) return { data: [] };

        const { data, error } = await supabase.rpc("get_subject_options", {
          p_branch_id: branchId,
          p_program_id: programId ?? null,
          p_semester: semester != null ? Number(semester) : null,
          p_search: search.trim() || null,
        });
        if (error) return { error };

        const rows = (data ?? []).map((subject) => ({
          id: subject.id,
          canonical_name: subject.canonical_name,
          full_name: subject.full_name,
          branch_id: subject.branch_id,
          semester: subject.semester != null ? Number(subject.semester) : null,
          scheme_names: Array.isArray(subject.scheme_names) ? subject.scheme_names : [],
        }));
        return { data: rows };
      },
    }),

    // Branch-wide semester stats for the Overview dashboard — papers and
    // canonical question counts grouped by semester.
    getDashboardOverview: builder.query({
      async queryFn({ branchId, programId }) {
        if (!branchId) return { data: null };

        const { branchIds, error: branchError } = await resolveBranchIds(branchId, programId);
        if (branchError) return { error: branchError };

        const { data: subjects, error: subjectError } = await supabase
          .from("subject")
          .select("id, subject_alias ( semester, question_paper ( id, processing_status ) )")
          .in("branch_id", branchIds)
          .eq("is_active", true);
        if (subjectError) return { error: subjectError };

        const subjectIds = (subjects ?? []).map((subject) => subject.id);
        const questionsBySubject = new Map();

        if (subjectIds.length > 0) {
          const chunkSize = 80;
          for (let offset = 0; offset < subjectIds.length; offset += chunkSize) {
            const chunk = subjectIds.slice(offset, offset + chunkSize);
            const { data: topics, error: topicError } = await supabase
              .from("topic")
              .select("subject_id, question ( id )")
              .in("subject_id", chunk)
              .eq("is_active", true)
              .eq("question.is_active", true);
            if (topicError) return { error: topicError };

            for (const topic of topics ?? []) {
              const count = (topic.question ?? []).length;
              if (count === 0) continue;
              questionsBySubject.set(
                topic.subject_id,
                (questionsBySubject.get(topic.subject_id) ?? 0) + count,
              );
            }
          }
        }

        const semesterStats = aggregateSemesterStats(subjects, questionsBySubject);
        const totals = buildDashboardTotals(subjects, semesterStats, questionsBySubject);

        return { data: { semesterStats, totals } };
      },
    }),
  };
}
