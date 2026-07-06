import { supabase } from "../../../utils/supabase";

import { formatLecturerCollegeName } from "../../../lib/lecturerAccount";

function normalizeAnswer(row, extras = {}) {
  if (!row) return null;
  return {
    id: row.id,
    questionId: row.question_id,
    subjectId: row.subject_id,
    authorId: row.author_id,
    status: row.status,
    approvalCount: Number(row.approval_count ?? 0),
    likeCount: Number(row.like_count ?? 0),
    marksTotal: Number(row.marks_total ?? 0),
    contentJson: row.content_json ?? { parts: [] },
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    authorName:
      row.author?.display_name ||
      [row.author?.first_name, row.author?.last_name].filter(Boolean).join(" ") ||
      "Lecturer",
    authorBadge: row.author?.lifetime_badge ?? "none",
    authorLoyaltyTier: row.author?.annual_loyalty_tier ?? "none",
    authorTotalPoints: Number(row.author?.total_points ?? 0),
    authorVerified: Boolean(row.author?.is_verified),
    authorBio: row.author?.bio?.trim() || "",
    authorCollege: formatLecturerCollegeName(row.author),
    likedByMe: Boolean(extras.likedByMe),
    reviews: extras.reviews ?? [],
  };
}

function normalizeReview(row) {
  return {
    id: row.id,
    answerId: row.answer_id,
    reviewerId: row.reviewer_id,
    status: row.status,
    comment: row.comment,
    createdAt: row.created_at,
    reviewerName:
      row.reviewer?.display_name ??
      [row.reviewer?.first_name, row.reviewer?.last_name].filter(Boolean).join(" ") ??
      "Lecturer",
  };
}

function normalizeNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    linkPath: row.link_path,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

const ANSWER_SELECT = `
  id, question_id, subject_id, author_id, status, approval_count, like_count,
  marks_total, content_json, published_at, created_at, updated_at,
  author:author_id (
    first_name, last_name, display_name, lifetime_badge, annual_loyalty_tier,
    total_points, is_verified, bio
  )
`;

export function buildLecturerEndpoints(builder) {
  return {
    getLecturerProfile: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: null };
        const { data, error } = await supabase
          .from("lecturers")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) return { error };
        if (!data) return { data: null };
        return {
          data: {
            userId: data.user_id,
            firstName: data.first_name,
            lastName: data.last_name,
            displayName: data.display_name,
            bio: data.bio,
            phone: data.phone,
            institutionName: data.institution_name,
            isVerified: Boolean(data.is_verified),
            status: data.status,
            totalPoints: Number(data.total_points ?? 0),
            lifetimeBadge: data.lifetime_badge,
            annualLikesCount: Number(data.annual_likes_count ?? 0),
            annualLoyaltyTier: data.annual_loyalty_tier,
            loyaltyYear: Number(data.loyalty_year),
          },
        };
      },
      providesTags: (result, error, userId) => [{ type: "LecturerProfile", id: userId }],
    }),

    getMyLecturerSubjects: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };
        const { data, error } = await supabase
          .from("lecturer_subject")
          .select("id, subject_id, is_active, subject:subject_id ( id, canonical_name, full_name, branch_id )")
          .eq("user_id", userId)
          .eq("is_active", true);
        if (error) return { error };
        return {
          data: (data ?? []).map((row) => ({
            id: row.id,
            subjectId: row.subject_id,
            subjectName: row.subject?.canonical_name ?? row.subject?.full_name ?? "Subject",
            canonicalName: row.subject?.canonical_name ?? null,
            fullName: row.subject?.full_name ?? null,
            branchId: row.subject?.branch_id ?? null,
          })),
        };
      },
      providesTags: (result, error, userId) => [{ type: "LecturerSubjects", id: userId }],
    }),

    getMyLecturerPublishedCount: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: 0 };
        const { count, error } = await supabase
          .from("lecturer_answer")
          .select("id", { count: "exact", head: true })
          .eq("author_id", userId)
          .eq("status", "published");
        if (error) return { error };
        return { data: count ?? 0 };
      },
      providesTags: (result, error, userId) => [{ type: "LecturerPublishedCount", id: userId }],
    }),

    getLecturerAnswersForReview: builder.query({
      async queryFn({ userId, subjectIds = [] }) {
        if (!userId || subjectIds.length === 0) return { data: [] };

        const { data, error } = await supabase
          .from("lecturer_answer")
          .select(ANSWER_SELECT)
          .in("subject_id", subjectIds)
          .in("status", ["pending_review", "revisions_requested"])
          .neq("author_id", userId)
          .order("created_at", { ascending: false });

        if (error) return { error };

        const answerIds = (data ?? []).map((row) => row.id);
        let reviewsByAnswer = new Map();
        if (answerIds.length > 0) {
          const { data: reviews } = await supabase
            .from("lecturer_answer_review")
            .select("id, answer_id, reviewer_id, status, comment, created_at, reviewer:reviewer_id ( first_name, last_name, display_name )")
            .in("answer_id", answerIds);
          for (const review of reviews ?? []) {
            const list = reviewsByAnswer.get(review.answer_id) ?? [];
            list.push(normalizeReview(review));
            reviewsByAnswer.set(review.answer_id, list);
          }
        }

        return {
          data: (data ?? []).map((row) =>
            normalizeAnswer(row, { reviews: reviewsByAnswer.get(row.id) ?? [] }),
          ),
        };
      },
      providesTags: [{ type: "LecturerAnswers", id: "REVIEW_QUEUE" }],
    }),

    getMyLecturerAnswers: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };
        const { data, error } = await supabase
          .from("lecturer_answer")
          .select(ANSWER_SELECT)
          .eq("author_id", userId)
          .order("updated_at", { ascending: false });
        if (error) return { error };

        const answerIds = (data ?? []).map((row) => row.id);
        let reviewsByAnswer = new Map();
        if (answerIds.length > 0) {
          const { data: reviews } = await supabase
            .from("lecturer_answer_review")
            .select("id, answer_id, reviewer_id, status, comment, created_at, reviewer:reviewer_id ( first_name, last_name, display_name )")
            .in("answer_id", answerIds);
          for (const review of reviews ?? []) {
            const list = reviewsByAnswer.get(review.answer_id) ?? [];
            list.push(normalizeReview(review));
            reviewsByAnswer.set(review.answer_id, list);
          }
        }

        return {
          data: (data ?? []).map((row) =>
            normalizeAnswer(row, { reviews: reviewsByAnswer.get(row.id) ?? [] }),
          ),
        };
      },
      providesTags: (result, error, userId) => [
        { type: "LecturerAnswers", id: "MINE" },
        ...(userId ? [{ type: "LecturerAnswers", id: `MINE-${userId}` }] : []),
      ],
    }),

    getPublishedLecturerAnswersForQuestion: builder.query({
      async queryFn({ questionId, userId }) {
        if (!questionId) return { data: [] };

        const { data, error } = await supabase
          .from("lecturer_answer")
          .select(ANSWER_SELECT)
          .eq("question_id", questionId)
          .eq("status", "published")
          .order("published_at", { ascending: true });

        if (error) return { error };

        const answerIds = (data ?? []).map((row) => row.id);
        let likedSet = new Set();
        if (userId && answerIds.length > 0) {
          const { data: likes } = await supabase
            .from("lecturer_answer_like")
            .select("answer_id")
            .eq("user_id", userId)
            .in("answer_id", answerIds);
          likedSet = new Set((likes ?? []).map((row) => row.answer_id));
        }

        return {
          data: (data ?? []).map((row) => normalizeAnswer(row, { likedByMe: likedSet.has(row.id) })),
        };
      },
      providesTags: (result, error, { questionId }) => [
        { type: "LecturerAnswers", id: `QUESTION-${questionId}` },
      ],
    }),

    submitLecturerAnswer: builder.mutation({
      async queryFn({ questionId, contentJson, marksTotal }) {
        const { data, error } = await supabase.rpc("submit_lecturer_answer", {
          p_question_id: questionId,
          p_content_json: contentJson,
          p_marks_total: marksTotal,
        });
        if (error) return { error };
        return { data: { id: data } };
      },
      invalidatesTags: (result, error, arg, meta) => [
        { type: "LecturerAnswers", id: "REVIEW_QUEUE" },
        { type: "LecturerAnswers", id: `QUESTION-${arg.questionId}` },
        { type: "LecturerAnswers", id: "MINE" },
        { type: "LecturerPublishedCount" },
      ],
    }),

    reviseLecturerAnswer: builder.mutation({
      async queryFn({ answerId, contentJson, marksTotal }) {
        const { error } = await supabase.rpc("revise_lecturer_answer", {
          p_answer_id: answerId,
          p_content_json: contentJson,
          p_marks_total: marksTotal,
        });
        if (error) return { error };
        return { data: { ok: true } };
      },
      invalidatesTags: (result, error, arg) => [
        { type: "LecturerAnswers", id: "REVIEW_QUEUE" },
        { type: "LecturerAnswers", id: "MINE" },
        { type: "LecturerPublishedCount" },
        ...(arg.questionId ? [{ type: "LecturerAnswers", id: `QUESTION-${arg.questionId}` }] : []),
      ],
    }),

    submitLecturerReview: builder.mutation({
      async queryFn({ answerId, status, comment }) {
        const { data, error } = await supabase.rpc("submit_lecturer_review", {
          p_answer_id: answerId,
          p_status: status,
          p_comment: comment ?? null,
        });
        if (error) return { error };
        return { data: { id: data } };
      },
      invalidatesTags: [
        { type: "LecturerAnswers", id: "REVIEW_QUEUE" },
        { type: "LecturerAnswers", id: "MINE" },
        { type: "LecturerNotifications", id: "LIST" },
        { type: "LecturerPublishedCount" },
      ],
    }),

    toggleLecturerAnswerLike: builder.mutation({
      async queryFn({ answerId, questionId }) {
        const { data, error } = await supabase.rpc("toggle_lecturer_answer_like", {
          p_answer_id: answerId,
        });
        if (error) return { error };
        return { data: { liked: Boolean(data), questionId } };
      },
      invalidatesTags: (result, error, arg) => [
        { type: "LecturerAnswers", id: `QUESTION-${arg.questionId}` },
        { type: "LecturerProfile", id: "LIST" },
      ],
    }),

    recordLecturerAnswerView: builder.mutation({
      async queryFn({ answerId, questionId }) {
        const { data, error } = await supabase.rpc("record_lecturer_answer_view", {
          p_answer_id: answerId,
        });
        if (error) return { error };
        return { data: { recorded: Boolean(data), questionId } };
      },
      invalidatesTags: (result, error, arg) => [
        { type: "LecturerAnswers", id: `QUESTION-${arg.questionId}` },
        { type: "AdminLecturerRoyalties", id: "LIST" },
      ],
    }),

    getLecturerNotifications: builder.query({
      async queryFn(userId) {
        if (!userId) return { data: [] };
        const { data, error } = await supabase
          .from("lecturer_notification")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) return { error };
        return { data: (data ?? []).map(normalizeNotification) };
      },
      providesTags: (result, error, userId) => [{ type: "LecturerNotifications", id: userId }],
    }),

    markLecturerNotificationsRead: builder.mutation({
      async queryFn(userId) {
        const { error } = await supabase
          .from("lecturer_notification")
          .update({ read_at: new Date().toISOString() })
          .eq("user_id", userId)
          .is("read_at", null);
        if (error) return { error };
        return { data: { ok: true } };
      },
      invalidatesTags: (result, error, userId) => [{ type: "LecturerNotifications", id: userId }],
    }),

    addLecturerAnswerComment: builder.mutation({
      async queryFn({ answerId, body, reviewId }) {
        const { data: session } = await supabase.auth.getSession();
        const userId = session?.session?.user?.id;
        if (!userId) return { error: { message: "Not signed in" } };

        const { data, error } = await supabase
          .from("lecturer_answer_comment")
          .insert({
            answer_id: answerId,
            author_id: userId,
            review_id: reviewId ?? null,
            body,
          })
          .select("id")
          .single();
        if (error) return { error };
        return { data };
      },
      invalidatesTags: [{ type: "LecturerAnswers", id: "REVIEW_QUEUE" }],
    }),

    getAdminLecturers: builder.query({
      async queryFn() {
        const { data: rows, error } = await supabase
          .from("lecturers")
          .select(
            `user_id, first_name, last_name, display_name, phone, college_other_name,
             is_verified, status, created_at,
             college:college_id ( canonical_name, short_name, city ),
             branch:branch_id ( name, code )`,
          )
          .order("created_at", { ascending: false });

        if (error) return { error };

        const userIds = (rows ?? []).map((row) => row.user_id);
        let subjectsByUser = new Map();
        if (userIds.length > 0) {
          const { data: subjects, error: subError } = await supabase
            .from("lecturer_subject")
            .select("user_id, subject_id, is_active, subject:subject_id ( canonical_name, full_name )")
            .in("user_id", userIds);
          if (subError) return { error: subError };
          for (const row of subjects ?? []) {
            const list = subjectsByUser.get(row.user_id) ?? [];
            list.push({
              subjectId: row.subject_id,
              subjectName: row.subject?.canonical_name ?? row.subject?.full_name,
              isActive: row.is_active,
            });
            subjectsByUser.set(row.user_id, list);
          }
        }

        return {
          data: (rows ?? []).map((row) => ({
            id: row.user_id,
            name:
              row.display_name ||
              [row.first_name, row.last_name].filter(Boolean).join(" ") ||
              "—",
            phone: row.phone,
            collegeName:
              row.college_other_name ||
              row.college?.canonical_name ||
              row.college?.short_name ||
              "—",
            branchName: row.branch?.name ?? "—",
            isVerified: Boolean(row.is_verified),
            status: row.status,
            subjects: subjectsByUser.get(row.user_id) ?? [],
            createdAt: row.created_at,
          })),
        };
      },
      providesTags: [{ type: "AdminLecturers", id: "LIST" }],
    }),

    updateAdminLecturer: builder.mutation({
      async queryFn({ userId, status, isVerified }) {
        const patch = { updated_at: new Date().toISOString() };
        if (status != null) patch.status = status;
        if (isVerified != null) patch.is_verified = Boolean(isVerified);

        const { error } = await supabase.from("lecturers").update(patch).eq("user_id", userId);
        if (error) return { error };
        return { data: { ok: true } };
      },
      invalidatesTags: [{ type: "AdminLecturers", id: "LIST" }],
    }),

    getAdminLecturerRoyalties: builder.query({
      async queryFn() {
        const { data, error } = await supabase
          .from("lecturer_royalty_log")
          .select(
            "id, amount, currency, created_at, user_id, answer_id, lecturer:user_id ( display_name, first_name, last_name ), answer:answer_id ( question_id )",
          )
          .order("created_at", { ascending: false })
          .limit(200);
        if (error) return { error };
        return {
          data: (data ?? []).map((row) => ({
            id: row.id,
            amount: Number(row.amount),
            currency: row.currency,
            createdAt: row.created_at,
            lecturerName:
              row.lecturer?.display_name ||
              [row.lecturer?.first_name, row.lecturer?.last_name].filter(Boolean).join(" ") ||
              "—",
            questionId: row.answer?.question_id,
          })),
        };
      },
      providesTags: [{ type: "AdminLecturerRoyalties", id: "LIST" }],
    }),
  };
}
