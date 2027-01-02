import { supabase } from "../../../utils/supabase";
import { publicEdgeRequest } from "../../../utils/publicEdgeRequest";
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
      async queryFn({ branchId }, api) {
        if (!branchId) return { data: [] };

        const { data, error } = await publicEdgeRequest("public-vtu-catalog", {
          action: "semesters", branchId,
        }, { signal: api.signal });
        if (error) return { error };

        const semesters = (data?.data ?? [])
          .map((row) => Number(typeof row === "number" ? row : row.semester))
          .filter((n) => Number.isFinite(n));
        return { data: [...new Set(semesters)].sort((a, b) => a - b) };
      },
      providesTags: ["SubjectCatalog"],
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
      async queryFn({ branchId, semester = null, search = "" }, api) {
        if (!branchId || semester == null) return { data: [] };

        const { data, error } = await publicEdgeRequest("public-vtu-catalog", {
          action: "subjects", branchId, semester: Number(semester), search: search.trim(),
        }, { signal: api.signal });
        if (error) return { error };

        const rows = (data?.data ?? []).map((subject) => ({
          id: subject.id,
          canonical_name: subject.canonical_name,
          full_name: subject.full_name,
          branch_id: branchId,
          semester: subject.semester != null ? Number(subject.semester) : null,
          scheme_names: Array.isArray(subject.scheme_names) ? subject.scheme_names : [],
          paper_count: Number(subject.paper_count) || 0,
          exact_semester: subject.exact_semester === true,
        }));
        return { data: rows };
      },
      providesTags: ["SubjectCatalog"],
    }),

    // Branch-wide semester stats for the Overview dashboard — papers and
    // canonical question counts grouped by semester.
    getDashboardOverview: builder.query({
      async queryFn({ branchId, programId }) {
        if (!branchId) return { data: null };

        const { branchIds, error: branchError } = await resolveBranchIds(branchId, programId);
        if (branchError) return { error: branchError };

        // A subject may be owned by another branch but taught in this one
        // (subject_branch, e.g. a common subject shared by several branches),
        // so include those alongside the primary-branch subjects.
        const { data: memberRows, error: memberError } = await supabase
          .from("subject_branch")
          .select("subject_id")
          .in("branch_id", branchIds);
        if (memberError) return { error: memberError };
        const memberIds = [...new Set((memberRows ?? []).map((row) => row.subject_id))];
        // PostgREST rejects very long id.in.(...) filters (common branches can
        // link ~1,000 subjects), so fetch by primary branch plus bounded chunks.
        const byPrimary = await supabase
          .from("subject")
          .select("id, subject_alias ( id, semester )")
          .in("branch_id", branchIds)
          .eq("is_active", true);
        if (byPrimary.error) return { error: byPrimary.error };
        const seenSubject = new Set();
        const subjects = [...(byPrimary.data ?? [])];
        (byPrimary.data ?? []).forEach((row) => seenSubject.add(row.id));
        const MEMBER_CHUNK = 60;
        for (let offset = 0; offset < memberIds.length; offset += MEMBER_CHUNK) {
          const chunk = memberIds.slice(offset, offset + MEMBER_CHUNK);
          const { data: chunkRows, error: chunkError } = await supabase
            .from("subject")
            .select("id, subject_alias ( id, semester )")
            .in("id", chunk)
            .eq("is_active", true);
          if (chunkError) return { error: chunkError };
          (chunkRows ?? []).forEach((row) => {
            if (!seenSubject.has(row.id)) {
              seenSubject.add(row.id);
              subjects.push(row);
            }
          });
        }

        // PostgREST caps every response at 1000 rows. The old nested
        // select (topic -> question, alias -> paper) silently dropped
        // rows past that, so the Overview tiles under-counted. Count by
        // paging explicitly instead.
        const PAGE = 1000;
        const CHUNK = 100;
        const subjectIds = (subjects ?? []).map((subject) => subject.id);

        const topicSubject = new Map(); // topic id -> subject id
        for (let offset = 0; offset < subjectIds.length; offset += CHUNK) {
          const chunk = subjectIds.slice(offset, offset + CHUNK);
          for (let page = 0; ; page += 1) {
            const { data: rows, error: topicError } = await supabase
              .from("topic")
              .select("id, subject_id")
              .in("subject_id", chunk)
              .eq("is_active", true)
              .order("id", { ascending: true })
              .range(page * PAGE, page * PAGE + PAGE - 1);
            if (topicError) return { error: topicError };
            for (const row of rows ?? []) topicSubject.set(row.id, row.subject_id);
            if (!rows || rows.length < PAGE) break;
          }
        }

        const questionsBySubject = new Map();
        const topicIds = [...topicSubject.keys()];
        for (let offset = 0; offset < topicIds.length; offset += CHUNK) {
          const chunk = topicIds.slice(offset, offset + CHUNK);
          for (let page = 0; ; page += 1) {
            const { data: rows, error: qError } = await supabase
              .from("question")
              .select("topic_id")
              .in("topic_id", chunk)
              .eq("is_active", true)
              .order("id", { ascending: true })
              .range(page * PAGE, page * PAGE + PAGE - 1);
            if (qError) return { error: qError };
            for (const row of rows ?? []) {
              const sid = topicSubject.get(row.topic_id);
              if (sid) questionsBySubject.set(sid, (questionsBySubject.get(sid) ?? 0) + 1);
            }
            if (!rows || rows.length < PAGE) break;
          }
        }

        const aliasIds = (subjects ?? []).flatMap((subject) =>
          (subject.subject_alias ?? []).map((alias) => alias.id),
        );
        const papersByAlias = new Map();
        for (let offset = 0; offset < aliasIds.length; offset += CHUNK) {
          const chunk = aliasIds.slice(offset, offset + CHUNK);
          for (let page = 0; ; page += 1) {
            const { data: rows, error: paperError } = await supabase
              .from("question_paper")
              .select("subject_alias_id")
              .in("subject_alias_id", chunk)
              .eq("processing_status", "completed")
              .order("id", { ascending: true })
              .range(page * PAGE, page * PAGE + PAGE - 1);
            if (paperError) return { error: paperError };
            for (const row of rows ?? []) {
              papersByAlias.set(row.subject_alias_id, (papersByAlias.get(row.subject_alias_id) ?? 0) + 1);
            }
            if (!rows || rows.length < PAGE) break;
          }
        }

        const subjectsWithCounts = (subjects ?? []).map((subject) => ({
          ...subject,
          subject_alias: (subject.subject_alias ?? []).map((alias) => ({
            semester: alias.semester,
            question_paper: Array.from({ length: papersByAlias.get(alias.id) ?? 0 }, () => ({
              processing_status: "completed",
            })),
          })),
        }));

        const semesterStats = aggregateSemesterStats(subjectsWithCounts, questionsBySubject);
        const totals = buildDashboardTotals(subjects, semesterStats, questionsBySubject);

        return { data: { semesterStats, totals } };
      },
      providesTags: ["SubjectCatalog"],
    }),
  };
}
