import { invokeAuthenticatedEdgeFunction, supabase } from "../../../utils/supabase";

export function buildContributionEndpoints(builder) {
  // Common subjects live on ONE subject row whose primary branch may be a
  // different branch than the student's. subject_branch records every
  // branch that teaches it, so include those subjects alongside the ones
  // whose primary branch is the selected (or a common) branch.
  async function commonSubjectIds(branchIds) {
	const { data, error } = await supabase.from("subject_branch")
	  .select("subject_id")
	  .in("branch_id", branchIds);
	if (error) return { error };
	return { subjectIds: [...new Set((data ?? []).map((row) => row.subject_id))] };
  }

  const SUBJECT_ID_CHUNK = 60;
  // PostgREST rejects very long `id.in.(...)` filters (first-year "common"
  // branches link ~1,000 subjects), so fetch subjects in bounded chunks.
  async function fetchSubjectsInChunks(select, subjectIds, decorate) {
	const rows = [];
	for (let i = 0; i < subjectIds.length; i += SUBJECT_ID_CHUNK) {
		const chunk = subjectIds.slice(i, i + SUBJECT_ID_CHUNK);
		const { data, error } = await decorate(supabase.from("subject").select(select).in("id", chunk));
		if (error) return { error };
		rows.push(...(data ?? []));
	}
	return { data: rows };
  }

  return {
	getContributionUniversities: builder.query({
	  async queryFn() {
		const { data, error } = await supabase.from("university")
		  .select("id,name,short_name")
		  .eq("is_active", true)
		  .order("name");
		if (error) return { error };
		return { data: data ?? [] };
	  },
	}),

	getContributionPrograms: builder.query({
	  async queryFn(universityId) {
		if (!universityId) return { data: [] };
		const { data, error } = await supabase.from("program")
		  .select("id,name,code,university_id")
		  .eq("university_id", universityId)
		  .eq("is_active", true)
		  .order("name");
		if (error) return { error };
		return { data: data ?? [] };
	  },
	}),

	getContributionBranches: builder.query({
	  async queryFn(programId) {
		if (!programId) return { data: [] };
		const { data, error } = await supabase.from("branch")
		  .select("id,name,code,program_id")
		  .eq("program_id", programId)
		  .eq("is_active", true)
		  .eq("is_common", false)
		  .order("name");
		if (error) return { error };
		return { data: data ?? [] };
	  },
	}),

	getContributionSemesters: builder.query({
	  async queryFn({ branchId, programId }) {
		if (!branchId) return { data: [] };
		const { data: commonBranches, error: commonError } = await supabase.from("branch")
		  .select("id")
		  .eq("program_id", programId)
		  .eq("is_common", true)
		  .eq("is_active", true);
		if (commonError) return { error: commonError };
		const branchIds = [...new Set([branchId, ...(commonBranches ?? []).map((row) => row.id)])];
		const common = await commonSubjectIds(branchIds);
		if (common.error) return { error: common.error };
		const byBranch = await supabase.from("subject")
		  .select("subject_alias(semester)")
		  .in("branch_id", branchIds)
		  .eq("is_active", true);
		if (byBranch.error) return { error: byBranch.error };
		const byCommon = common.subjectIds.length
		  ? await fetchSubjectsInChunks("subject_alias(semester)", common.subjectIds, (q) => q.eq("is_active", true))
		  : { data: [] };
		if (byCommon.error) return { error: byCommon.error };
		const data = [...(byBranch.data ?? []), ...(byCommon.data ?? [])];
		const years = new Set();
		(data ?? []).forEach((row) => (row.subject_alias ?? []).forEach((alias) => {
		  const semester = Number(alias.semester);
		  if (Number.isInteger(semester) && semester >= 1 && semester <= 10) years.add(Math.ceil(semester / 2));
		}));
		return { data: [...years].sort((a, b) => a - b) };
	  },
	}),

	getContributionSubjects: builder.query({
	  async queryFn({ branchId, programId, semesterYear }) {
		if (!branchId || !semesterYear) return { data: [] };
		const semesters = [Number(semesterYear) * 2 - 1, Number(semesterYear) * 2];
		const { data: commonBranches, error: commonError } = await supabase.from("branch")
		  .select("id")
		  .eq("program_id", programId)
		  .eq("is_common", true)
		  .eq("is_active", true);
		if (commonError) return { error: commonError };
		const branchIds = [...new Set([branchId, ...(commonBranches ?? []).map((row) => row.id)])];
		const common = await commonSubjectIds(branchIds);
		if (common.error) return { error: common.error };
		const select = "id,canonical_name,full_name,branch_id,branch:branch_id(id,name),subject_alias!inner(id,semester,scheme:scheme_id(id,name,year_start,is_active))";
		const decorate = (q) => q.eq("is_active", true).in("subject_alias.semester", semesters);
		const byBranch = await decorate(supabase.from("subject").select(select).in("branch_id", branchIds));
		if (byBranch.error) return { error: byBranch.error };
		const byCommon = common.subjectIds.length
		  ? await fetchSubjectsInChunks(select, common.subjectIds, decorate)
		  : { data: [] };
		if (byCommon.error) return { error: byCommon.error };
		const seen = new Set();
		const data = [...(byBranch.data ?? []), ...(byCommon.data ?? [])]
		  .filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)))
		  .sort((a, b) => String(a.full_name ?? "").localeCompare(String(b.full_name ?? "")));
		return {
		  data: (data ?? []).map((subject) => ({
			...subject,
			subject_alias: (subject.subject_alias ?? []).filter((alias) => semesters.includes(Number(alias.semester)) && alias.scheme),
		  })).filter((subject) => subject.subject_alias.length > 0),
		};
	  },
	}),

	getContributionSchemes: builder.query({
	  async queryFn(programId) {
		if (!programId) return { data: [] };
		const { data, error } = await supabase.from("scheme")
		  .select("id,name,year_start,program_id")
		  .eq("program_id", programId)
		  // Schemes with papers still in circulation (2021 onwards); older retired
		  // schemes (2014/2017/2018) are excluded, is_active only marks the newest.
		  .gte("year_start", 2021)
		  .order("year_start", { ascending: false });
		if (error) return { error };
		return { data: data ?? [] };
	  },
	}),

	getContributionAvailablePapers: builder.query({
	  async queryFn(context) {
		if (!context) return { data: [] };
		if (typeof context === "object") {
		  const { data, error } = await supabase.rpc("get_student_custom_contribution_papers", {
			p_branch_id: context.branchId,
			p_scheme_id: context.schemeId,
			p_semester: context.semester,
			p_custom_subject_name: context.customSubjectName,
		  });
		  if (error) return { error };
		  return { data: data ?? [] };
		}
		const { data, error } = await supabase.from("question_paper")
		  .select("id,year,session,exam_variant,file_name,total_questions")
		  .eq("subject_alias_id", context)
		  .eq("processing_status", "completed")
		  .order("year", { ascending: false });
		if (error) return { error };
		return { data: data ?? [] };
	  },
	  providesTags: () => [{ type: "PaperContribution", id: "AVAILABLE" }],
	}),

	contributeQuestionPaper: builder.mutation({
	  async queryFn({ file, subjectAliasId, branchId, schemeId, semester, customSubjectName, requestId }) {
		const formData = new FormData();
		formData.set("file", file);
		formData.set("subjectAliasId", subjectAliasId);
		formData.set("branchId", branchId);
		// The scheme is derived from the paper's subject code; an explicit
		// scheme id is only sent by older callers.
		if (schemeId) formData.set("schemeId", schemeId);
		formData.set("semester", String(semester));
		if (customSubjectName) formData.set("customSubjectName", customSubjectName);
		formData.set("requestId", requestId);
		const { data, error } = await invokeAuthenticatedEdgeFunction(
		  "contribute-question-paper",
		  { body: formData },
		  { retries: 1 },
		);
		if (error) {
		  const response = error.context;
		  if (response && typeof response.clone === "function") {
			const body = await response.clone().json().catch(() => null);
			if (body?.error) return { error: { message: body.error, status: response.status } };
		  }
		  return { error };
		}
		if (data?.error) return { error: { message: data.error } };
		return { data };
	  },
	  invalidatesTags: (result) => result?.status
		? [
			{ type: "PaperContribution", id: "ADMIN_LIST" },
			{ type: "PaperContribution", id: "AVAILABLE" },
			{ type: "PaperContribution", id: "MY_EARNINGS" },
			...(result.status === "accepted" ? [{ type: "SearchCredits", id: "ME" }] : []),
		  ]
		: [],
	}),

	moderatePaperContribution: builder.mutation({
	  async queryFn({ contributionId, decision }) {
		const { data, error } = await supabase.rpc("moderate_student_paper_contribution", {
		  p_contribution_id: contributionId,
		  p_decision: decision,
		});
		if (error) return { error };
		return { data };
	  },
	  invalidatesTags: (result) => result
		? [{ type: "PaperContribution", id: "ADMIN_LIST" }, { type: "PaperContribution", id: "AVAILABLE" }, { type: "PaperContribution", id: "MY_EARNINGS" }, { type: "SearchCredits", id: "ME" }]
		: [],
	}),

	publishPaperContribution: builder.mutation({
	  async queryFn(contributionId) {
		const { data, error } = await invokeAuthenticatedEdgeFunction(
		  "publish-contribution",
		  { body: { contributionId } },
		  { retries: 0 },
		);
		if (error) {
		  const response = error.context;
		  if (response && typeof response.clone === "function") {
			const body = await response.clone().json().catch(() => null);
			if (body?.error) return { error: { message: body.error, status: response.status } };
		  }
		  return { error };
		}
		if (data?.error) return { error: { message: data.error } };
		return { data };
	  },
	  invalidatesTags: [
		{ type: "PaperContribution", id: "ADMIN_LIST" },
		{ type: "PaperContribution", id: "AVAILABLE" },
	  ],
	}),

	deletePaperContribution: builder.mutation({
	  async queryFn(contributionId) {
		const { data, error } = await supabase.rpc("admin_delete_student_paper_contribution", { p_id: contributionId });
		if (error) return { error: { message: error.message, status: 403 } };
		return { data };
	  },
	  invalidatesTags: [{ type: "PaperContribution", id: "ADMIN_LIST" }, { type: "PaperContribution", id: "AVAILABLE" }],
	}),

	getAdminPaperContributions: builder.query({
	  async queryFn({ page = 1, pageSize = 20, search = "", status = "all", scheme = "all" } = {}) {
		let request = supabase.from("student_paper_contribution").select(`
		  id,uploader_id,idempotency_key,subject_alias_id,branch_id,scheme_id,semester,custom_subject_name,year,session,exam_variant,file_name,storage_path,file_hash,
		  extracted_metadata,status,duplicate_question_paper_id,duplicate_contribution_id,failure_detail,credits_awarded,created_at,published_paper_id,published_at,publish_detail,
		  branch:branch_id(name,program:program_id(name,university:university_id(name,short_name))),scheme:scheme_id(name,year_start),
		  subject_alias:subject_alias_id(full_name,semester,subject:subject_id(full_name,canonical_name)),
		  uploader:uploader_id(full_name,first_name,last_name)
		`).order("created_at", { ascending: false }).limit(2000);
		if (status !== "all") request = request.eq("status", status);
if (scheme && scheme !== "all") request = request.eq("scheme_id", scheme);
		const { data, error } = await request;
		if (error) return { error };
		const query = search.trim().toLowerCase();
		const filtered = (data ?? []).filter((row) => {
		  if (!query) return true;
		  const alias = row.subject_alias;
		  const subject = alias?.subject;
		  const branch = subject?.branch;
		  const haystack = [row.file_name, row.status, row.failure_detail, row.custom_subject_name, alias?.full_name, subject?.canonical_name,
			subject?.full_name, row.branch?.name, row.branch?.program?.name, row.branch?.program?.university?.name,
			row.scheme?.name, branch?.name, branch?.program?.name, branch?.program?.university?.name,
			alias?.scheme?.name, row.uploader?.full_name, row.uploader?.first_name, row.uploader?.last_name,
			row.extracted_metadata?.subject_name, row.extracted_metadata?.subject_code]
			.filter(Boolean).join(" ").toLowerCase();
		  return haystack.includes(query);
		});
		const start = (page - 1) * pageSize;
		return { data: { rows: filtered.slice(start, start + pageSize), totalCount: filtered.length } };
	  },
	  providesTags: [{ type: "PaperContribution", id: "ADMIN_LIST" }],
	}),

	getMyContributionEarnings: builder.query({
	  async queryFn() {
		const { data, error } = await supabase.rpc("get_my_paper_contribution_earnings");
		if (error) return { error };
		let row = data;
		if (typeof row === "string") {
		  try {
			row = JSON.parse(row);
		  } catch {
			row = null;
		  }
		}
		return { data: row ?? null };
	  },
	  providesTags: [{ type: "PaperContribution", id: "MY_EARNINGS" }],
	}),
  };
}
