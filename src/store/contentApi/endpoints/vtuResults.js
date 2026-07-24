import { invokeAuthenticatedEdgeFunction, supabase } from "../../../utils/supabase";

function normalizeLookup(data) {
  if (!data || typeof data !== "object") {
    return { found: false, usn: "", can_edit: true, semesters: [], rank: {} };
  }
  return {
    found: Boolean(data.found),
    usn: data.usn ?? data.profile?.usn ?? "",
    can_edit: Boolean(data.can_edit),
    is_owner: Boolean(data.is_owner),
    profile: data.profile ?? null,
    semesters: Array.isArray(data.semesters) ? data.semesters : [],
    active_semester: data.active_semester ?? null,
    active_sgpa: data.active_sgpa != null ? Number(data.active_sgpa) : null,
    rank: data.rank ?? {},
  };
}

async function edgeError(data, error) {
  if (data?.error) return { error: { message: String(data.error) } };
  if (!error) return null;

  try {
    const ctx = error?.context;
    if (ctx && typeof ctx.json === "function") {
      const body = await ctx.json();
      if (body?.error) return { error: { message: String(body.error) } };
    }
  } catch {
    // fall through
  }

  return { error: { message: error.message || "Request failed" } };
}

export function buildVtuResultsEndpoints(builder) {
  return {
    getMyResultUsn: builder.query({
      async queryFn() {
        const { data, error } = await supabase.rpc("get_my_result_usn");
        if (error) return { error };
        return { data: data ?? null };
      },
      providesTags: [{ type: "VtuResults", id: "MY_USN" }],
    }),

    lookupStudentResult: builder.query({
      async queryFn(usn) {
        const trimmed = String(usn ?? "").trim();
        if (!trimmed) return { data: null };

        const { data, error } = await supabase.rpc("lookup_student_result", {
          p_usn: trimmed,
        });
        if (error) return { error };
        return { data: normalizeLookup(data) };
      },
      providesTags: (_result, _error, usn) => [
        { type: "VtuResults", id: String(usn ?? "").trim().toUpperCase() },
      ],
    }),

    upsertMyResultSemester: builder.mutation({
      async queryFn(payload) {
        const { data, error } = await supabase.rpc("upsert_my_result_semester", {
          p_usn: payload.usn,
          p_full_name: payload.fullName,
          p_semester: Number(payload.semester),
          p_subjects: payload.subjects,
          p_college_code: payload.collegeCode || null,
          p_college_name: payload.collegeName || null,
          p_branch_code: payload.branchCode || null,
          p_branch_name: payload.branchName || null,
          p_scheme_label: payload.schemeLabel || null,
          p_exam_session: payload.examSession || null,
        });
        if (error) return { error };
        return { data: normalizeLookup(data) };
      },
      invalidatesTags: (_result, _error, arg) => [
        { type: "VtuResults", id: String(arg?.usn ?? "").trim().toUpperCase() },
        { type: "VtuResults", id: "MY_USN" },
      ],
    }),

    listVtuFetchExams: builder.query({
      async queryFn() {
        const { data, error } = await invokeAuthenticatedEdgeFunction("fetch-vtu-result", {
          body: { action: "list_exams" },
        });
        const fail = await edgeError(data, error);
        if (fail) return fail;
        return {
          data: Array.isArray(data?.exams) ? data.exams : [],
        };
      },
      providesTags: [{ type: "VtuResults", id: "FETCH_EXAMS" }],
    }),

    startVtuFetchSession: builder.mutation({
      async queryFn({ examPath }) {
        const { data, error } = await invokeAuthenticatedEdgeFunction(
          "fetch-vtu-result",
          {
            body: { action: "start", examPath },
          },
          // Cold starts are common; give the invoke layer one retry, then
          // let the modal / edge startSession retries handle the rest.
          { retries: 2, delayMs: 700 },
        );
        const fail = await edgeError(data, error);
        if (fail) return fail;
        if (!data?.captchaBase64) {
          return { error: { message: "Captcha image was empty." } };
        }
        return { data };
      },
    }),

    submitVtuFetchResult: builder.mutation({
      async queryFn(payload) {
        const { data, error } = await invokeAuthenticatedEdgeFunction(
          "fetch-vtu-result",
          {
            body: {
              action: "submit",
              usn: payload.usn,
              examPath: payload.examPath,
              examLabel: payload.examLabel,
              token: payload.token,
              jsToken: payload.jsToken,
              sessionCookie: payload.sessionCookie,
              captchaCode: payload.captchaCode,
            },
          },
          { retries: 0 },
        );
        const fail = await edgeError(data, error);
        if (fail) return fail;
        return {
          data: {
            ...data,
            result: normalizeLookup(data?.result),
          },
        };
      },
      invalidatesTags: (_result, _error, arg) => [
        { type: "VtuResults", id: String(arg?.usn ?? "").trim().toUpperCase() },
        { type: "VtuResults", id: "MY_USN" },
      ],
    }),
  };
}
