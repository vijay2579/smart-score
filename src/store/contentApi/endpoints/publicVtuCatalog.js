import { invokeEdgeFunction } from "../../../utils/supabase";

async function invokeCatalog(body) {
  const { data, error } = await invokeEdgeFunction("public-vtu-catalog", { body });
  if (error) {
    return {
      error: {
        status: Number(error?.context?.status) || "CUSTOM_ERROR",
        error: error?.message || "Public VTU catalog is unavailable.",
      },
    };
  }

  if (data?.error) {
    return { error: { status: "CUSTOM_ERROR", error: String(data.error) } };
  }

  if (!Array.isArray(data?.data)) {
    return { error: { status: "CUSTOM_ERROR", error: "The VTU catalog returned an invalid response." } };
  }

  return { data: data.data };
}

export function buildPublicVtuCatalogEndpoints(builder) {
  return {
    getPublicVtuBranches: builder.query({
      async queryFn() {
        return invokeCatalog({ action: "branches" });
      },
      keepUnusedDataFor: 300,
    }),

    getPublicVtuSemesters: builder.query({
      async queryFn({ branchId }) {
        return invokeCatalog({ action: "semesters", branchId });
      },
      providesTags: ["SubjectCatalog"],
      keepUnusedDataFor: 300,
    }),

    getPublicVtuSubjects: builder.query({
      async queryFn({ branchId, semester, search = "" }) {
        return invokeCatalog({ action: "subjects", branchId, semester, search });
      },
      providesTags: ["SubjectCatalog"],
      keepUnusedDataFor: 120,
    }),
  };
}
