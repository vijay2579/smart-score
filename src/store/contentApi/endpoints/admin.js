import { buildShortlistMarksHitFromCachedProof } from "../../../utils/predictedExamPaper";
import { supabase } from "../../../utils/supabase";

export function buildAdminEndpoints(builder) {
  return {
    // Every branch-scoped subject, its live paper count (shown for
    // context only — a subject's price never scales with it), and its
    // currently-saved `subject_pricing` row (if any).
    getAdminSubjectsPricing: builder.query({
      async queryFn() {
        const [subjectsRes, aliasesRes, papersRes, pricingRes] = await Promise.all([
          supabase
            .from("subject")
            .select("id, canonical_name, full_name, branch_id, branch:branch_id ( id, name )")
            .order("canonical_name", { ascending: true }),
          supabase.from("subject_alias").select("id, subject_id"),
          supabase.from("question_paper").select("id, subject_alias_id").eq("processing_status", "completed"),
          supabase.from("subject_pricing").select("subject_id, base_amount, currency, validity_days, is_active"),
        ]);

        if (subjectsRes.error) return { error: subjectsRes.error };
        if (aliasesRes.error) return { error: aliasesRes.error };
        if (papersRes.error) return { error: papersRes.error };
        if (pricingRes.error) return { error: pricingRes.error };

        const subjectIdByAliasId = new Map((aliasesRes.data ?? []).map((a) => [a.id, a.subject_id]));
        const paperCountBySubjectId = new Map();
        for (const paper of papersRes.data ?? []) {
          const subjectId = subjectIdByAliasId.get(paper.subject_alias_id);
          if (!subjectId) continue;
          paperCountBySubjectId.set(subjectId, (paperCountBySubjectId.get(subjectId) ?? 0) + 1);
        }

        const pricingBySubjectId = new Map((pricingRes.data ?? []).map((p) => [p.subject_id, p]));

        const data = (subjectsRes.data ?? []).map((subject) => ({
          id: subject.id,
          canonicalName: subject.canonical_name,
          fullName: subject.full_name,
          branchId: subject.branch_id,
          branchName: subject.branch?.name ?? "—",
          paperCount: paperCountBySubjectId.get(subject.id) ?? 0,
          pricing: pricingBySubjectId.get(subject.id) ?? null,
        }));

        return { data };
      },
      providesTags: (result) => [
        ...(result ?? []).map((s) => ({ type: "SubjectPricing", id: s.id })),
        { type: "SubjectPricing", id: "ADMIN_LIST" },
      ],
    }),

    // Loads the defaults used for newly inserted subjects (DB trigger).
    getSubjectPricingDefaults: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("subject_pricing_defaults")
          .select("base_amount, validity_days, currency")
          .eq("id", 1)
          .maybeSingle();
        if (error) return { error };
        return {
          data: {
            baseAmount: Number(data?.base_amount ?? 99),
            validityDays: Number(data?.validity_days ?? 90),
            currency: data?.currency ?? "INR",
          },
        };
      },
      providesTags: [{ type: "SubjectPricing", id: "DEFAULTS" }],
    }),

    // Saves defaults (for future subjects) and stamps every existing
    // subject with the same amount + validity window.
    applyDefaultSubjectPricing: builder.mutation({
      async queryFn({ subjectIds, baseAmount, validityDays, currency = "INR" }) {
        const { error: defaultsError } = await supabase.from("subject_pricing_defaults").upsert(
          {
            id: 1,
            base_amount: baseAmount,
            validity_days: validityDays,
            currency,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (defaultsError) return { error: defaultsError };

        const rows = (subjectIds ?? []).map((subjectId) => ({
          subject_id: subjectId,
          base_amount: baseAmount,
          validity_days: validityDays,
          currency,
          is_active: true,
        }));
        if (rows.length > 0) {
          const { error } = await supabase.from("subject_pricing").upsert(rows, { onConflict: "subject_id" });
          if (error) return { error };
        }
        return { data: true };
      },
      invalidatesTags: (_result, _error, { subjectIds }) => [
        ...(subjectIds ?? []).map((id) => ({ type: "SubjectPricing", id })),
        { type: "SubjectPricing", id: "ADMIN_LIST" },
        { type: "SubjectPricing", id: "DEFAULTS" },
      ],
    }),

    // ── Admin: Users console ─────────────────────────────────────
    // Paginated + filterable read of every student, reachable only
    // because of the "admin_read_all_users" RLS policy added
    // alongside "own_profile" in 02_permissions.sql — a non-admin
    // calling this would just get their own single row back (or an
    // empty page past page 1). university/program/branch/college are
    // joined in purely for display; each filter is an optional exact
    // match, applied only when the caller actually passes it.
    getAdminUsers: builder.query({
      async queryFn({
        page = 1,
        pageSize = 15,
        search = "",
        universityId,
        universityIds,
        programId,
        branchId,
        isVerified,
        isAdmin,
      } = {}) {
        let request = supabase
          .from("app_user")
          .select(
            `id, full_name, first_name, last_name, phone, current_sem, is_verified, is_admin, created_at, college_other_name,
             university:university_id ( id, name ),
             program:program_id ( id, name ),
             branch:branch_id ( id, name ),
             college:college_id ( id, canonical_name )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        const trimmed = search.trim();
        if (trimmed) {
          const escaped = trimmed.replace(/[%_,]/g, "\\$&");
          request = request.or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
        }
        const selectedUniversityIds = Array.isArray(universityIds)
          ? universityIds.filter(Boolean)
          : universityId
            ? [universityId]
            : [];
        if (selectedUniversityIds.length === 1) {
          request = request.eq("university_id", selectedUniversityIds[0]);
        } else if (selectedUniversityIds.length > 1) {
          request = request.in("university_id", selectedUniversityIds);
        }
        if (programId) request = request.eq("program_id", programId);
        if (branchId) request = request.eq("branch_id", branchId);
        if (isVerified !== undefined && isVerified !== null) request = request.eq("is_verified", isVerified);
        if (isAdmin !== undefined && isAdmin !== null) request = request.eq("is_admin", isAdmin);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };

        const userIds = (data ?? []).map((user) => user.id);
        let deviceCountByUserId = new Map();
        if (userIds.length > 0) {
          // Not returned via a join — user_device is a many-rows-per-user
          // table with no natural single-row embed, so it's a separate
          // batched lookup scoped to just this page's users.
          const { data: deviceRows, error: deviceError } = await supabase
            .from("user_device")
            .select("user_id")
            .in("user_id", userIds);
          if (deviceError) return { error: deviceError };
          deviceCountByUserId = (deviceRows ?? []).reduce((map, row) => {
            map.set(row.user_id, (map.get(row.user_id) ?? 0) + 1);
            return map;
          }, new Map());
        }

        const rows = (data ?? []).map((user) => ({
          ...user,
          deviceCount: deviceCountByUserId.get(user.id) ?? 0,
        }));

        return { data: { rows, totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminUsers", id: "LIST" }],
    }),

    // Support action for a user stuck at the registered-device login cap (e.g.
    // lost/sold an old device) — clears all registered device rows via
    // admin_reset_user_devices() so their next sign-in registers fresh.
    resetUserDevices: builder.mutation({
      async queryFn({ userId }) {
        if (!userId) {
          return { error: { message: "User id is required." } };
        }

        const { data, error } = await supabase.rpc("admin_reset_user_devices", { p_user_id: userId });

        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "AdminUsers", id: "LIST" }],
    }),

    // ── Admin: Payments console ───────────────────────────────────
    // Paginated + filterable read of every payment_order, reachable
    // via the "admin_read_all_orders"/"admin_read_all_order_items" RLS
    // policies added in 02_permissions.sql. Search-by-buyer is done as
    // a two-step lookup (resolve matching app_user ids first, then
    // filter payment_order.user_id IN (...)) rather than trying to
    // filter on a joined column directly — PostgREST can't apply an
    // ilike/or filter against an embedded resource's own columns in a
    // single request.
    // Flat subject list for admin consoles (payments filter, etc.) —
    // unlike getSubjectOptions this is not branch-scoped.
    getAdminSubjectOptions: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("subject")
          .select("id, canonical_name, full_name")
          .eq("is_active", true)
          .order("canonical_name", { ascending: true });

        if (error) return { error };
        return { data: data ?? [] };
      },
    }),

    getAdminPayments: builder.query({
      async queryFn({
        page = 1,
        pageSize = 15,
        statuses,
        discountPercents,
        subjectIds,
        dateFrom,
        dateTo,
        search = "",
      } = {}) {
        let matchingUserIds = null;
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          const escaped = trimmedSearch.replace(/[%_,]/g, "\\$&");
          const { data: matchedUsers, error: userSearchError } = await supabase
            .from("app_user")
            .select("id")
            .or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
          if (userSearchError) return { error: userSearchError };

          matchingUserIds = (matchedUsers ?? []).map((u) => u.id);
          if (matchingUserIds.length === 0) {
            return { data: { rows: [], totalCount: 0 } };
          }
        }

        const hasSubjectFilter = Array.isArray(subjectIds) && subjectIds.length > 0;
        const itemRelation = hasSubjectFilter ? "payment_order_item!inner" : "payment_order_item";

        let request = supabase
          .from("payment_order")
          .select(
            `id, amount_total, amount_paid, currency, discount_percent, status,
             gateway_order_id, gateway_payment_id, created_at,
             user:user_id ( id, full_name, phone ),
             ${itemRelation} ( id, base_amount, validity_days, subject:subject_id ( id, canonical_name, full_name ) )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (Array.isArray(statuses) && statuses.length > 0) request = request.in("status", statuses);
        if (Array.isArray(discountPercents) && discountPercents.length > 0) {
          request = request.in(
            "discount_percent",
            discountPercents.map((value) => Number(value)),
          );
        }
        if (hasSubjectFilter) request = request.in("payment_order_item.subject_id", subjectIds);
        if (dateFrom) request = request.gte("created_at", dateFrom);
        if (dateTo) request = request.lte("created_at", dateTo);
        if (matchingUserIds) request = request.in("user_id", matchingUserIds);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminPayments", id: "LIST" }],
    }),

    // Paginated admin read of syllabus-search credit pack purchases.
    getAdminCreditPayments: builder.query({
      async queryFn({ page = 1, pageSize = 15, statuses, credits, dateFrom, dateTo, search = "" } = {}) {
        let matchingUserIds = null;
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          const escaped = trimmedSearch.replace(/[%_,]/g, "\\$&");
          const { data: matchedUsers, error: userSearchError } = await supabase
            .from("app_user")
            .select("id")
            .or(`full_name.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
          if (userSearchError) return { error: userSearchError };

          matchingUserIds = (matchedUsers ?? []).map((u) => u.id);
          if (matchingUserIds.length === 0) {
            return { data: { rows: [], totalCount: 0 } };
          }
        }

        let request = supabase
          .from("search_credit_order")
          .select(
            `id, credits, amount_total, amount_paid, currency, status,
             gateway_order_id, gateway_payment_id, created_at,
             user:user_id ( id, full_name, phone ),
             pack:pack_id ( id, credits, amount )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (Array.isArray(statuses) && statuses.length > 0) request = request.in("status", statuses);
        if (Array.isArray(credits) && credits.length > 0) {
          request = request.in(
            "credits",
            credits.map((value) => Number(value)),
          );
        }
        if (dateFrom) request = request.gte("created_at", dateFrom);
        if (dateTo) request = request.lte("created_at", dateTo);
        if (matchingUserIds) request = request.in("user_id", matchingUserIds);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminCreditPayments", id: "LIST" }],
    }),

    getAdminPredictionReportCandidates: builder.query({
      async queryFn(minCompletedPapers = 5) {
        const { data, error } = await supabase.rpc("admin_list_prediction_report_candidates", {
          p_min_completed_papers: minCompletedPapers,
        });
        if (error) return { error };

        // Marks covered = top-40 shortlist % (same helper as PredictionConfidenceNote).
        const rows = (Array.isArray(data) ? data : []).map((row) => {
          const summary =
            row?.report_status === "ready" && row?.proof
              ? buildShortlistMarksHitFromCachedProof(row.proof)
              : null;
          const { proof: _proof, ...rest } = row ?? {};
          return {
            ...rest,
            marks_rate: summary ? summary.hitRate : null,
            prepared_marks: summary ? summary.hitMarks : null,
            total_marks: summary ? summary.totalMarks : null,
            question_hits: summary ? summary.hitCount : null,
          };
        });

        return { data: rows };
      },
      providesTags: [{ type: "PredictionAnalysis", id: "ADMIN_CANDIDATES" }],
    }),

    clearAdminPredictionReport: builder.mutation({
      async queryFn({ subjectId, latestPaperId }) {
        if (!subjectId || !latestPaperId) {
          return { error: { message: "Subject and latest paper are required." } };
        }

        const { data, error } = await supabase.rpc("admin_clear_prediction_report", {
          p_subject_id: subjectId,
          p_latest_paper_id: latestPaperId,
        });
        if (error) return { error };
        if (data?.success === false) {
          return { error: { message: data.error ?? "Could not clear this report." } };
        }
        return { data };
      },
      invalidatesTags: [
        { type: "PredictionAnalysis", id: "ADMIN_CANDIDATES" },
        { type: "PredictionAnalysis", id: "LIST" },
      ],
    }),

    clearAllAdminPredictionReports: builder.mutation({
      async queryFn() {
        const { data, error } = await supabase.rpc("admin_clear_all_prediction_reports");
        if (error) return { error };
        if (data?.success === false) {
          return { error: { message: data.error ?? "Could not clear reports." } };
        }
        return { data };
      },
      invalidatesTags: [
        { type: "PredictionAnalysis", id: "ADMIN_CANDIDATES" },
        { type: "PredictionAnalysis", id: "LIST" },
      ],
    }),

    getAdminModelPaperCandidates: builder.query({
      async queryFn({ minCompletedPapers = 5, minQuestions = 1 } = {}) {
        const { data, error } = await supabase.rpc("admin_list_model_paper_candidates", {
          p_min_completed_papers: minCompletedPapers,
          p_min_questions: minQuestions,
        });
        if (error) return { error };
        return { data: Array.isArray(data) ? data : [] };
      },
      providesTags: [{ type: "ModelPapers", id: "ADMIN_CANDIDATES" }],
    }),

    getAdminInsightsOverview: builder.query({
      async queryFn({
        universityIds,
        programIds,
        branchIds,
        subjectIds,
        semesters,
        dateFrom,
        dateTo,
        hotLimit = 10,
      } = {}) {
        const { data, error } = await supabase.rpc("admin_get_insights_overview", {
          p_university_ids: universityIds?.length ? universityIds : null,
          p_program_ids: programIds?.length ? programIds : null,
          p_branch_ids: branchIds?.length ? branchIds : null,
          p_subject_ids: subjectIds?.length ? subjectIds : null,
          p_semesters: semesters?.length ? semesters.map(Number) : null,
          p_date_from: dateFrom || null,
          p_date_to: dateTo || null,
          p_hot_limit: hotLimit,
        });
        if (error) return { error };
        return {
          data: data ?? {
            kpis: {},
            revenue_trend: [],
            hot_subjects: [],
            unlocks_by_branch: [],
            signups_trend: [],
          },
        };
      },
      providesTags: [{ type: "AdminInsights", id: "OVERVIEW" }],
    }),
  };
}
