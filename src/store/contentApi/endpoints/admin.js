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
      invalidatesTags: (result, error, { subjectIds }) => [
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
      async queryFn({ page = 1, pageSize = 15, search = "", universityId, programId, branchId, isVerified, isAdmin } = {}) {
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
        if (universityId) request = request.eq("university_id", universityId);
        if (programId) request = request.eq("program_id", programId);
        if (branchId) request = request.eq("branch_id", branchId);
        if (isVerified !== undefined && isVerified !== null) request = request.eq("is_verified", isVerified);
        if (isAdmin !== undefined && isAdmin !== null) request = request.eq("is_admin", isAdmin);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminUsers", id: "LIST" }],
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

    getAdminFeedbackSummary: builder.query({
      async queryFn() {
        const [ratingsResult, feedbackCountResult] = await Promise.all([
          supabase.from("user_app_rating").select("rating"),
          supabase.from("user_feedback").select("id", { count: "exact", head: true }),
        ]);

        if (ratingsResult.error) return { error: ratingsResult.error };
        if (feedbackCountResult.error) return { error: feedbackCountResult.error };

        const ratings = ratingsResult.data ?? [];
        const totalRatings = ratings.length;
        const averageRating =
          totalRatings > 0
            ? Math.round((ratings.reduce((sum, row) => sum + row.rating, 0) / totalRatings) * 10) / 10
            : null;

        return {
          data: {
            totalRatings,
            averageRating,
            totalFeedback: feedbackCountResult.count ?? 0,
          },
        };
      },
      providesTags: [{ type: "AdminFeedback", id: "SUMMARY" }],
    }),

    getAdminFeedback: builder.query({
      async queryFn({ page = 1, pageSize = 15, category = "all" } = {}) {
        let request = supabase
          .from("user_feedback")
          .select(
            `id, category, message, created_at,
             user:user_id ( id, full_name, first_name, last_name, phone )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (category && category !== "all") {
          request = request.eq("category", category);
        }

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminFeedback", id: "LIST" }],
    }),

    getAdminRatings: builder.query({
      async queryFn({ page = 1, pageSize = 15 } = {}) {
        const from = (page - 1) * pageSize;
        const { data, error, count } = await supabase
          .from("user_app_rating")
          .select(
            `user_id, rating, created_at,
             user:user_id ( id, full_name, first_name, last_name, phone )`,
            { count: "exact" },
          )
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);

        if (error) return { error };
        return { data: { rows: data ?? [], totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminFeedback", id: "RATINGS" }],
    }),
  };
}
