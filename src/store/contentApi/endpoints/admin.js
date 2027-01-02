import { buildShortlistMarksHitFromCachedProof } from "../../../utils/predictedExamPaper";
// Sums ai_extraction_result rows (one per extraction run, including failed
// runs) per paper so admin pages can show what each paper cost in Gemini.
const loadPaperCosts = async (paperIds) => {
  const ids = [...new Set((paperIds ?? []).filter(Boolean))];
  const byPaper = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data, error } = await supabase
      .from("ai_extraction_result")
      .select("question_paper_id, model_name, input_tokens, output_tokens, estimated_cost, processing_time_ms, created_at")
      .in("question_paper_id", chunk)
      .limit(2000);
    if (error) return byPaper; // cost display is best-effort, never blocks the page
    for (const row of data ?? []) {
      const key = row.question_paper_id;
      const acc = byPaper.get(key) ?? { usd: 0, runs: 0, inputTokens: 0, outputTokens: 0, models: new Set(), lastAt: null };
      acc.usd += Number(row.estimated_cost ?? 0);
      acc.inputTokens += Number(row.input_tokens ?? 0);
      acc.outputTokens += Number(row.output_tokens ?? 0);
      if (row.model_name) acc.models.add(row.model_name);
      acc.runs += 1;
      if (!acc.lastAt || row.created_at > acc.lastAt) acc.lastAt = row.created_at;
      byPaper.set(key, acc);
    }
  }
  return byPaper;
};
import { supabase } from "../../../utils/supabase";
import {
  buildAdminPaperRows,
  paperProcessingRowMatchesDateRange,
  paperProcessingRowMatchesFilters,
  paperProcessingRowMatchesScheme,
  paperProcessingRowMatchesSubject,
  classifyReprocessReason,
  REPROCESS_STALE_MINUTES,
} from "../../../utils/paperProcessingIssues";
import {
  isMissingLinkedPaymentColumnError,
  isMissingStatusColumnError,
  paymentQueryStatusOrDefault,
  PAYMENT_QUERY_STATUS_IDS,
} from "./paymentQueries";

function normalizeAdminPaymentQueryRows(rows) {
  return (rows ?? []).map((row) => ({
    ...row,
    status: paymentQueryStatusOrDefault(row.status),
  }));
}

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
        collegeIds,
        collegeOtherNames,
        programId,
        branchId,
        semesters,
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
        const selectedCollegeIds = Array.isArray(collegeIds)
          ? [...new Set(collegeIds.map(Number).filter((value) => Number.isInteger(value)))]
          : [];
        const selectedCollegeNames = Array.isArray(collegeOtherNames)
          ? [...new Set(collegeOtherNames.map((name) => String(name).trim()).filter(Boolean))]
          : [];
        if (selectedCollegeIds.length > 0 && selectedCollegeNames.length > 0) {
          const quotedNames = selectedCollegeNames
            .map((name) => `"${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
            .join(",");
          request = request.or(
            `college_id.in.(${selectedCollegeIds.join(",")}),college_other_name.in.(${quotedNames})`,
          );
        } else if (selectedCollegeIds.length === 1) {
          request = request.eq("college_id", selectedCollegeIds[0]);
        } else if (selectedCollegeIds.length > 1) {
          request = request.in("college_id", selectedCollegeIds);
        } else if (selectedCollegeNames.length === 1) {
          request = request.eq("college_other_name", selectedCollegeNames[0]);
        } else if (selectedCollegeNames.length > 1) {
          request = request.in("college_other_name", selectedCollegeNames);
        }
        if (programId) request = request.eq("program_id", programId);
        if (branchId) request = request.eq("branch_id", branchId);
        const selectedSemesters = Array.isArray(semesters)
          ? [...new Set(semesters.map(Number).filter((value) => Number.isInteger(value)))]
          : [];
        if (selectedSemesters.length === 1) {
          request = request.eq("current_sem", selectedSemesters[0]);
        } else if (selectedSemesters.length > 1) {
          request = request.in("current_sem", selectedSemesters);
        }
        if (isVerified !== undefined && isVerified !== null) request = request.eq("is_verified", isVerified);
        if (isAdmin !== undefined && isAdmin !== null) request = request.eq("is_admin", isAdmin);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };

        const userIds = (data ?? []).map((user) => user.id);
        let devicesByUserId = new Map();
        if (userIds.length > 0) {
          // Not returned via a join — user_device is a many-rows-per-user
          // table with no natural single-row embed, so it's a separate
          // batched lookup scoped to just this page's users.
          const { data: deviceRows, error: deviceError } = await supabase
            .from("user_device")
            .select("user_id, device_label, is_active, last_active_at")
            .in("user_id", userIds);
          if (deviceError) return { error: deviceError };
          devicesByUserId = (deviceRows ?? []).reduce((map, row) => {
            const list = map.get(row.user_id) ?? [];
            list.push({
              label: row.device_label,
              isActive: row.is_active,
              lastActiveAt: row.last_active_at,
            });
            map.set(row.user_id, list);
            return map;
          }, new Map());
          for (const list of devicesByUserId.values()) {
            list.sort((a, b) => {
              if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
              return new Date(b.lastActiveAt ?? 0) - new Date(a.lastActiveAt ?? 0);
            });
          }
        }

        // Remaining search credits per user (admin-only RPC; the table's
        // RLS only exposes a user's own row). Users without a credit row
        // get 0.
        let creditsByUserId = new Map();
        if (userIds.length > 0) {
          const { data: creditRows, error: creditError } = await supabase.rpc(
            "admin_get_user_search_credits",
            { p_user_ids: userIds },
          );
          if (creditError) return { error: creditError };
          creditsByUserId = new Map((creditRows ?? []).map((row) => [row.user_id, row.balance ?? 0]));
        }

        const rows = (data ?? []).map((user) => {
          const devices = devicesByUserId.get(user.id) ?? [];
          return {
            ...user,
            devices,
            deviceCount: devices.length,
            credits: creditsByUserId.get(user.id) ?? 0,
          };
        });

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

    grantAdminSearchCredits: builder.mutation({
      async queryFn({ userId = null, credits }) {
        if (!Number.isInteger(credits) || credits < 1 || credits > 10000) {
          return { error: { message: "Credits must be a whole number between 1 and 10000." } };
        }

        const { data, error } = await supabase.rpc("admin_grant_search_credits", {
          p_user_id: userId,
          p_credits: credits,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "AdminUsers", id: "LIST" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    setAllUsersSearchCredits: builder.mutation({
      async queryFn({ balance }) {
        if (!Number.isInteger(balance) || balance < 0 || balance > 10000) {
          return { error: { message: "Credits must be a whole number between 0 and 10000." } };
        }

        const { data, error } = await supabase.rpc("admin_set_all_users_search_credits", {
          p_balance: balance,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "AdminUsers", id: "LIST" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

    // ── Admin: shared Predicted Questions links ──────────────────
    // RPC-based (security definer + is_admin_user) because
    // syllabus_search_report is only readable by its owner via RLS.
    getAdminReportShareLinks: builder.query({
      async queryFn({ page = 1, pageSize = 15, search, status = "shared" } = {}) {
        const { data, error } = await supabase.rpc("admin_list_report_share_links", {
          p_search: search?.trim() || null,
          p_status: status || "all",
          p_limit: pageSize,
          p_offset: (page - 1) * pageSize,
        });
        if (error) return { error };
        const rows = data ?? [];
        return { data: { rows, totalCount: Number(rows[0]?.total_count ?? 0) } };
      },
      providesTags: [{ type: "AdminShareLinks", id: "LIST" }],
    }),

    revokeAdminReportShareLink: builder.mutation({
      async queryFn(reportId) {
        const { data, error } = await supabase.rpc("admin_revoke_report_share_link", {
          p_report_id: reportId,
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "AdminShareLinks", id: "LIST" }],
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
    reviewCreditUpiRequest: builder.mutation({
      async queryFn({ orderId, approve }) {
        const { data, error } = await supabase.rpc("admin_review_credit_upi_request", {
          p_order_id: orderId,
          p_approve: Boolean(approve),
        });
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [
        { type: "AdminCreditPayments", id: "LIST" },
        { type: "SearchCredits", id: "ME" },
      ],
    }),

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
             gateway_order_id, gateway_payment_id, payment_method, upi_reference,
             student_note, reviewed_at, created_at,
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

    getAdminSecurityEvents: builder.query({
      async queryFn({ page = 1, pageSize = 15, eventTypes, dateFrom, dateTo } = {}) {
        let request = supabase
          .from("security_event")
          .select("id, user_id, event_type, device_label, other_device_label, detail, created_at", {
            count: "exact",
          })
          .order("created_at", { ascending: false });

        if (Array.isArray(eventTypes) && eventTypes.length > 0) request = request.in("event_type", eventTypes);
        if (dateFrom) request = request.gte("created_at", dateFrom);
        if (dateTo) request = request.lte("created_at", dateTo);

        const from = (page - 1) * pageSize;
        const { data, error, count } = await request.range(from, from + pageSize - 1);

        if (error) return { error };

        // security_event.user_id points at auth.users (deliberately, to
        // avoid a sign-up race — see 01_schema.sql), not app_user, so it
        // can't be embedded via a normal PostgREST FK join. Same batched
        // lookup pattern as getAdminUsers' device counts below.
        const userIds = [...new Set((data ?? []).map((row) => row.user_id).filter(Boolean))];
        let userById = new Map();
        if (userIds.length > 0) {
          const { data: userRows, error: userError } = await supabase
            .from("app_user")
            .select("id, full_name, phone")
            .in("id", userIds);
          if (userError) return { error: userError };
          userById = new Map((userRows ?? []).map((user) => [user.id, user]));
        }

        const rows = (data ?? []).map((row) => ({ ...row, user: userById.get(row.user_id) ?? null }));

        return { data: { rows, totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminSecurityEvents", id: "LIST" }],
    }),

    getAdminPaymentQueries: builder.query({
      async queryFn({
        page = 1,
        pageSize = 15,
        categories,
        statuses,
        category = "all",
        status = "all",
      } = {}) {
        const from = (page - 1) * pageSize;
        const categoryList = Array.isArray(categories)
          ? categories.filter(Boolean)
          : category && category !== "all"
            ? [category]
            : [];
        const statusList = Array.isArray(statuses)
          ? statuses.filter(Boolean)
          : status && status !== "all"
            ? [status]
            : [];

        function buildRequest(selectFields, applyStatusFilter) {
          let request = supabase
            .from("user_payment_query")
            .select(selectFields, { count: "exact" })
            .order("created_at", { ascending: false });

          if (categoryList.length === 1) {
            request = request.eq("category", categoryList[0]);
          } else if (categoryList.length > 1) {
            request = request.in("category", categoryList);
          }
          if (applyStatusFilter && statusList.length === 1) {
            request = request.eq("status", statusList[0]);
          } else if (applyStatusFilter && statusList.length > 1) {
            request = request.in("status", statusList);
          }

          return request.range(from, from + pageSize - 1);
        }

        const fullSelect = `id, category, message, order_reference, attachment_path, status, linked_payment_kind, linked_payment_id, created_at,
             user:user_id ( id, full_name, first_name, last_name, phone )`;

        let { data, error, count } = await buildRequest(fullSelect, true);

        if (error && isMissingLinkedPaymentColumnError(error)) {
          ({ data, error, count } = await buildRequest(
            `id, category, message, order_reference, attachment_path, status, created_at,
               user:user_id ( id, full_name, first_name, last_name, phone )`,
            true,
          ));
        }

        if (error && isMissingStatusColumnError(error)) {
          ({ data, error, count } = await buildRequest(
            `id, category, message, order_reference, attachment_path, linked_payment_kind, linked_payment_id, created_at,
               user:user_id ( id, full_name, first_name, last_name, phone )`,
            false,
          ));
        }

        if (error && isMissingLinkedPaymentColumnError(error)) {
          ({ data, error, count } = await buildRequest(
            `id, category, message, order_reference, attachment_path, created_at,
               user:user_id ( id, full_name, first_name, last_name, phone )`,
            false,
          ));
        }

        if (error) return { error };

        let rows = normalizeAdminPaymentQueryRows(data);
        if (statusList.length > 0) {
          const allowed = new Set(statusList);
          rows = rows.filter((row) => allowed.has(row.status));
        }

        return { data: { rows, totalCount: count ?? 0 } };
      },
      providesTags: [{ type: "AdminPaymentQueries", id: "LIST" }],
    }),

    updateAdminPaymentQueryStatus: builder.mutation({
      async queryFn({ id, status }) {
        if (!id) return { error: { message: "Dispute id is required." } };
        if (!PAYMENT_QUERY_STATUS_IDS.includes(status)) {
          return { error: { message: "Invalid status." } };
        }

        const { data, error } = await supabase
          .from("user_payment_query")
          .update({ status })
          .eq("id", id)
          .select("id, status")
          .single();

        if (error) {
          if (isMissingStatusColumnError(error)) {
            return { error: { message: "Status column is not available yet. Run the latest database migration." } };
          }
          return { error };
        }

        return { data: { ...data, status: paymentQueryStatusOrDefault(data.status) } };
      },
      invalidatesTags: [{ type: "AdminPaymentQueries", id: "LIST" }, "UserPaymentQuery"],
    }),

    getAdminLinkedPaymentOrder: builder.query({
      async queryFn({ paymentId, kind }) {
        if (!paymentId) return { error: { message: "Payment id is required." } };

        if (kind === "credit") {
          const { data, error } = await supabase
            .from("search_credit_order")
            .select(
              `id, credits, amount_total, amount_paid, currency, status,
               payment_gateway, gateway_order_id, gateway_payment_id, created_at,
               pack:pack_id ( id, credits, amount )`,
            )
            .eq("id", paymentId)
            .maybeSingle();

          if (error) return { error };
          if (!data) return { error: { message: "Credit payment not found." } };
          return { data: { kind: "credit", order: data } };
        }

        const { data, error } = await supabase
          .from("payment_order")
          .select(
            `id, amount_total, amount_paid, currency, discount_percent, status,
             payment_gateway, gateway_order_id, gateway_payment_id, created_at,
             payment_order_item ( id, base_amount, validity_days, subject:subject_id ( id, canonical_name, full_name ) )`,
          )
          .eq("id", paymentId)
          .maybeSingle();

        if (error) return { error };
        if (!data) return { error: { message: "Subscription payment not found." } };
        return { data: { kind: "subscription", order: data } };
      },
    }),

    getAdminPaperIssues: builder.query({
      async queryFn({
        page = 1,
        pageSize = 15,
        search = "",
        stages,
        outcomes,
        subjectIds,
        schemeIds,
        semesters,
        resolution,
        dateFrom,
        dateTo,
      } = {}) {
        const { data: issueRows, error: issueError } = await supabase
          .from("paper_processing_issue")
          .select(
            `id, question_paper_id, storage_path, file_name, stage, outcome, issue_code,
             title, message, technical_detail, extracted_metadata, folder_subject_code,
             folder_subject_name, folder_canonical_name, year, session, resolved_at, created_at`,
          )
          .order("created_at", { ascending: false })
          .limit(1000);

        if (issueError) return { error: issueError };

        let paperQuery = supabase
          .from("question_paper")
          .select(`
            id, year, session, exam_variant, file_name, storage_path, processing_status, processing_error,
            total_questions, created_at, updated_at,
            subject_alias:subject_alias_id (
              full_name,
              subject:subject_id ( id, canonical_name, full_name ),
              scheme:scheme_id ( id, name )
            )
          `)
          .order("updated_at", { ascending: false })
          .limit(1500);

        if (dateFrom) paperQuery = paperQuery.gte("created_at", dateFrom);
        if (dateTo) paperQuery = paperQuery.lte("created_at", dateTo);

        const { data: paperRows, error: paperError } = await paperQuery;
        if (paperError) return { error: paperError };

        // One display row per uploaded file (paper), not one per event —
        // see buildAdminPaperRows for how upload/extraction/issue events
        // for the same file are collapsed together.
        const merged = buildAdminPaperRows(paperRows, issueRows);

        const costs = await loadPaperCosts([
          ...(paperRows ?? []).map((row) => row.id),
          ...merged.map((row) => row.questionPaperId),
        ]);
        for (const row of merged) {
          row.aiCost = row.questionPaperId ? costs.get(row.questionPaperId) ?? null : null;
        }

        const subjectFilter = Array.isArray(subjectIds) && subjectIds.length > 0 ? subjectIds : null;

        let subjectCanonicalNames = null;
        if (subjectFilter) {
          const { data: subjectRows, error: subjectError } = await supabase
            .from("subject")
            .select("id, canonical_name")
            .in("id", subjectFilter);
          if (subjectError) return { error: subjectError };
          subjectCanonicalNames = new Set((subjectRows ?? []).map((subject) => subject.canonical_name));
        }

        const schemeFilter = Array.isArray(schemeIds) && schemeIds.length > 0 ? schemeIds : null;

        const trimmed = search.trim().toLowerCase();
        const filtered = merged.filter((row) => {
          if (!paperProcessingRowMatchesFilters(row, { stages, outcomes, semesters, resolution })) return false;
          if (!paperProcessingRowMatchesSubject(row, subjectFilter, subjectCanonicalNames)) return false;
          if (!paperProcessingRowMatchesScheme(row, schemeFilter)) return false;
          if (!paperProcessingRowMatchesDateRange(row, dateFrom, dateTo)) return false;
          if (!trimmed) return true;
          const haystack = [
            row.storagePath,
            row.fileName,
            row.title,
            row.message,
            row.folderSubjectName,
            row.folderCanonicalName,
            row.technicalDetail,
            row.totalQuestions != null ? String(row.totalQuestions) : null,
            row.searchText,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(trimmed);
        });

        const from = (page - 1) * pageSize;
        return {
          data: {
            rows: filtered.slice(from, from + pageSize),
            totalCount: filtered.length,
          },
        };
      },
      providesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Papers that stopped before question extraction finished: failed
    // papers, plus pending/processing papers that have made no progress
    // for REPROCESS_STALE_MINUTES. Each row can be sent through
    // retry-paper-processing again ("Reprocess").
    getAdminReprocessQueue: builder.query({
      async queryFn() {
        const staleBefore = new Date(Date.now() - REPROCESS_STALE_MINUTES * 60_000).toISOString();
        const { data, error } = await supabase
          .from("question_paper")
          .select(`
            id, year, session, file_name, storage_path, processing_status, processing_error,
            total_questions, printed_subject_code, created_at, updated_at,
            subject_alias:subject_alias_id (
              full_name, code,
              subject:subject_id ( id, canonical_name, full_name )
            )
          `)
          .or(
            `processing_status.eq.failed,and(processing_status.in.(pending,processing),updated_at.lt.${staleBefore})`,
          )
          .order("updated_at", { ascending: true })
          .limit(1000);

        if (error) return { error };

        // Completed papers whose extraction skipped question numbers (or a
        // blocked page) — reprocessing re-reads the PDF.
        const { data: gapIssues, error: gapError } = await supabase
          .from("paper_processing_issue")
          .select("question_paper_id, issue_code")
          .is("resolved_at", null)
          .in("issue_code", ["question_numbers_missing", "page_extraction_blocked", "low_quality_extraction"])
          .not("question_paper_id", "is", null)
          .limit(500);
        if (gapError) return { error: gapError };
        const issueCodesByPaper = new Map();
        for (const issue of gapIssues ?? []) {
          const list = issueCodesByPaper.get(issue.question_paper_id) ?? [];
          if (issue.issue_code && !list.includes(issue.issue_code)) list.push(issue.issue_code);
          issueCodesByPaper.set(issue.question_paper_id, list);
        }
        const gapPaperIds = [...issueCodesByPaper.keys()];
        let gapPapers = [];
        if (gapPaperIds.length > 0) {
          const { data: gapRows, error: gapRowsError } = await supabase
            .from("question_paper")
            .select(`
              id, year, session, file_name, storage_path, processing_status, processing_error,
              total_questions, printed_subject_code, created_at, updated_at,
              subject_alias:subject_alias_id (
                full_name, code,
                subject:subject_id ( id, canonical_name, full_name )
              )
            `)
            .in("id", gapPaperIds)
            .eq("processing_status", "completed")
            .limit(500);
          if (gapRowsError) return { error: gapRowsError };
          gapPapers = gapRows ?? [];
        }

        const costs = await loadPaperCosts([...gapPapers, ...(data ?? [])].map((paper) => paper.id));
        const rows = [...gapPapers, ...(data ?? [])].map((paper) => {
          const schemeMatch = String(paper.storage_path ?? "").match(/\/(\d{4}) Scheme\//);
          const subject = paper.subject_alias?.subject;
          return {
            id: paper.id,
            fileName: paper.file_name,
            storagePath: paper.storage_path,
            schemeYear: schemeMatch ? Number(schemeMatch[1]) : null,
            subjectName: subject?.full_name ?? paper.subject_alias?.full_name ?? null,
            canonicalName: subject?.canonical_name ?? null,
            printedSubjectCode: paper.printed_subject_code ?? paper.subject_alias?.code ?? null,
            year: paper.year,
            session: paper.session,
            totalQuestions: paper.total_questions,
            issueCodes: issueCodesByPaper.get(paper.id) ?? [],
            processingStatus: paper.processing_status,
            processingError: paper.processing_error ?? null,
            reason: classifyReprocessReason({
              processingStatus: paper.processing_status,
              processingError: paper.processing_error,
              totalQuestions: paper.total_questions,
              issueCodes: issueCodesByPaper.get(paper.id) ?? [],
            }),
            createdAt: paper.created_at,
            updatedAt: paper.updated_at,
            aiCost: costs.get(paper.id) ?? null,
          };
        });

        // Papers currently being parsed. The Reprocess queue runs one paper
        // at a time: nothing new is started until this list is empty.
        const { data: activeRows, error: activeError } = await supabase
          .from("question_paper")
          .select("id, file_name, updated_at, subject_alias:subject_alias_id ( subject:subject_id ( full_name ) )")
          .in("processing_status", ["pending", "processing"])
          .gte("updated_at", staleBefore)
          .order("updated_at", { ascending: true })
          .limit(5);
        if (activeError) return { error: activeError };

        const active = (activeRows ?? []).map((paper) => ({
          id: paper.id,
          label: paper.subject_alias?.subject?.full_name ?? paper.file_name,
          updatedAt: paper.updated_at,
        }));

        return { data: { rows, active } };
      },
      providesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Flat scheme list for the admin "Fix scheme" picker — university/
    // program names joined in purely for display so an admin can tell
    // schemes apart across institutions without a dedicated filter.
    getAdminSchemeOptions: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("scheme")
          .select(
            `id, name, year_start, year_end,
             university:university_id ( id, short_name ),
             program:program_id ( id, code ),
             aliases:subject_alias ( count )`,
          )
          .order("year_start", { ascending: false });

        if (error) return { error };
        // How many subjects each scheme has, so pickers can hide schemes
        // that were never seeded (e.g. 2014/2017) and nothing can match.
        return { data: (data ?? []).map((scheme) => ({ ...scheme, subjectCount: scheme.aliases?.[0]?.count ?? 0 })) };
      },
    }),

    // Admin correction for a paper whose curriculum scheme handle-paper-upload
    // flagged instead of guessing silently ('scheme_unresolved',
    // 'scheme_alias_unconfirmed', or 'scheme_conflict'). Re-points the
    // paper's subject_alias, bulk-refreshes question_appearance.scheme_year,
    // and resolves the matching paper_processing_issue rows — all inside
    // admin_fix_question_paper_scheme() (02_permissions.sql).
    fixQuestionPaperScheme: builder.mutation({
      async queryFn({ questionPaperId, schemeId }) {
        if (!questionPaperId || !schemeId) {
          return { error: { message: "Question paper and scheme are required." } };
        }

        const { data, error } = await supabase.rpc("admin_fix_question_paper_scheme", {
          p_question_paper_id: questionPaperId,
          p_scheme_id: schemeId,
        });

        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Generic dismiss for 'flagged' issues with no dedicated fix flow
    // (e.g. page_extraction_blocked). See admin_resolve_paper_issue().
    resolvePaperIssue: builder.mutation({
      async queryFn({ issueId }) {
        if (!issueId) {
          return { error: { message: "Issue id is required." } };
        }

        const { data, error } = await supabase.rpc("admin_resolve_paper_issue", {
          p_issue_id: issueId,
        });

        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Undo an accidental upload: removes one paper and every question
    // occurrence it created. See admin_delete_question_paper() — the
    // RPC only touches DB rows, so the PDF itself is removed from the
    // "question-papers" bucket here afterwards using the storage_path it
    // returns. Storage cleanup failing does NOT roll back the DB
    // deletion, but — unlike before — it's surfaced back to the caller
    // (storageRemovalFailed) instead of only console.error'd: leftover
    // bytes at that same path are not harmless here, since a corrected
    // re-upload to that same filename/path would otherwise get served
    // the old file's content again (see the admin_delete_question_papers
    // storage RLS policy in 02_permissions.sql for the fix that makes
    // this removal actually succeed).
    deleteQuestionPaper: builder.mutation({
      async queryFn({ questionPaperId }) {
        if (!questionPaperId) {
          return { error: { message: "Question paper id is required." } };
        }

        const { data, error } = await supabase.rpc("admin_delete_question_paper", {
          p_question_paper_id: questionPaperId,
        });
        if (error) return { error };

        let storageRemovalFailed = false;
        if (data?.storage_path) {
          const { error: storageError } = await supabase.storage
            .from("question-papers")
            .remove([data.storage_path]);
          if (storageError) {
            console.error("Deleted paper's DB rows but failed to remove its file from storage", storageError);
            storageRemovalFailed = true;
          }
        }

        return { data: { ...data, storageRemovalFailed } };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Undo an accidentally-created subject entirely: every paper under
    // it, its topics/question bank, and the subject row itself. Blocked
    // server-side (admin_delete_subject) if the subject has any real
    // payment/subscription history.
    deleteSubject: builder.mutation({
      async queryFn({ subjectId }) {
        if (!subjectId) {
          return { error: { message: "Subject id is required." } };
        }

        const { data, error } = await supabase.rpc("admin_delete_subject", {
          p_subject_id: subjectId,
        });
        if (error) return { error };

        const storagePaths = Array.isArray(data?.storage_paths) ? data.storage_paths : [];
        let storageRemovalFailed = false;
        if (storagePaths.length > 0) {
          const { error: storageError } = await supabase.storage
            .from("question-papers")
            .remove(storagePaths);
          if (storageError) {
            console.error("Deleted subject's DB rows but failed to remove some files from storage", storageError);
            storageRemovalFailed = true;
          }
        }

        return { data: { ...data, storageRemovalFailed } };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    // Re-runs processing for a failed paper without a fresh re-upload —
    // either re-extracting an existing question_paper row, or (if the
    // failure happened before that row was ever created, e.g.
    // "upload_failed") re-running the whole upload pipeline against the
    // same file still sitting in storage. See retry-paper-processing.
    // Admin "Reprocess" on a completed paper (missing questions):
    // retry-paper-processing only accepts failed papers, so move it back to
    // failed first via admin_reset_paper_for_reprocess(), then call retry.
    resetPaperForReprocess: builder.mutation({
      async queryFn(paperId) {
        if (!paperId) return { error: { message: "Paper id is required." } };
        const { data, error } = await supabase.rpc("admin_reset_paper_for_reprocess", {
          p_paper_id: paperId,
        });
        if (error) return { error };
        if (!data) return { error: { message: "This paper can't be reprocessed right now." } };
        return { data };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    retryPaperProcessing: builder.mutation({
      async queryFn({ paperId, storagePath, issueId }) {
        if (!paperId && !storagePath) {
          return { error: { message: "Paper id or storage path is required." } };
        }

        const { data, error } = await supabase.functions.invoke("retry-paper-processing", {
          body: {
            paper_id: paperId ?? null,
            storage_path: paperId ? null : storagePath,
            issue_id: issueId ?? null,
          },
        });

        if (error) return { error };
        if (data?.success === false) return { error: { message: data.error ?? "Could not retry this paper." } };
        return { data };
      },
      invalidatesTags: [{ type: "AdminPaperIssues", id: "LIST" }],
    }),

    getAdminAiSettings: builder.query({
      async queryFn() {
        const { data, error } = await supabase.functions.invoke("admin-ai-settings", { method: "GET" });
        if (error) {
          let message = error.message || "Could not load AI settings.";
          try {
            const body = await error.context?.json?.();
            if (body?.error) message = body.error;
          } catch {
            // keep the generic message
          }
          return { error: { message } };
        }
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
      providesTags: [{ type: "AdminAiSettings", id: "CURRENT" }],
    }),

    saveAdminAiSettings: builder.mutation({
      async queryFn(settings) {
        const { data, error } = await supabase.functions.invoke("admin-ai-settings", { method: "PUT", body: { settings } });
        if (error) return { error: { message: error.message || "Could not save AI settings." } };
        if (data?.error) return { error: { message: data.error } };
        return { data };
      },
      invalidatesTags: [{ type: "AdminAiSettings", id: "CURRENT" }],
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

    // Admin → User activity: overview KPIs, per-user aggregates and
    // top pages for the selected window / device type.
    getAdminUserActivity: builder.query({
      async queryFn({ days = 7, device = null, includeAdmin = false } = {}) {
        const { data, error } = await supabase.rpc("admin_get_user_activity", {
          p_days: days,
          p_device: device || null,
          p_include_admin: Boolean(includeAdmin),
        });
        if (error) return { error };
        return {
          data: {
            overview: data?.overview ?? {},
            users: Array.isArray(data?.users) ? data.users : [],
            topPages: Array.isArray(data?.top_pages) ? data.top_pages : [],
          },
        };
      },
      providesTags: [{ type: "UserActivity", id: "LIST" }],
    }),

    getAdminUserActivityTimeline: builder.query({
      async queryFn({ userId, days = 30 } = {}) {
        if (!userId) return { data: [] };
        const { data, error } = await supabase.rpc("admin_get_user_activity_timeline", {
          p_user_id: userId,
          p_days: days,
        });
        if (error) return { error };
        return { data: Array.isArray(data) ? data : [] };
      },
      providesTags: (result, error, arg) => [{ type: "UserActivity", id: `TL-${arg?.userId}` }],
    }),

    // Admin → Traffic & visitors: every page view (anonymous or signed in)
    // recorded by the track-visit function, aggregated per preset window.
    getAdminTraffic: builder.query({
      async queryFn({ preset = "today", start = null, end = null, device = null, includeAdmin = false } = {}) {
        const { data, error } = await supabase.rpc("admin_get_traffic", {
          p_preset: preset,
          p_start: start,
          p_end: end,
          p_device: device || null,
          p_include_admin: Boolean(includeAdmin),
        });
        if (error) return { error };
        return {
          data: {
            range: data?.range ?? null,
            previous: data?.previous ?? null,
            overview: data?.overview ?? {},
            previousOverview: data?.previousOverview ?? {},
            botsFiltered: Number(data?.botsFiltered) || 0,
            daily: Array.isArray(data?.daily) ? data.daily : [],
            hourly: Array.isArray(data?.hourly) ? data.hourly : [],
            pages: Array.isArray(data?.pages) ? data.pages : [],
            devices: Array.isArray(data?.devices) ? data.devices : [],
            os: Array.isArray(data?.os) ? data.os : [],
            browsers: Array.isArray(data?.browsers) ? data.browsers : [],
            countries: Array.isArray(data?.countries) ? data.countries : [],
            sources: Array.isArray(data?.sources) ? data.sources : [],
            referrers: Array.isArray(data?.referrers) ? data.referrers : [],
          },
        };
      },
      providesTags: [{ type: "UserActivity", id: "TRAFFIC" }],
    }),

    // Traffic snapshot behind the "AdSense readiness" checklist.
    getAdsenseReadiness: builder.query({
      async queryFn() {
        const { data, error } = await supabase.rpc("admin_get_adsense_readiness", {});
        if (error) return { error };
        return { data: data ?? {} };
      },
      providesTags: [{ type: "UserActivity", id: "TRAFFIC" }],
    }),
  };
}
