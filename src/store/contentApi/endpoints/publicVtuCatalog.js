import { publicEdgeRequest } from "../../../utils/publicEdgeRequest";

async function invokeCatalog(body, signal) {
  const result = await publicEdgeRequest("public-vtu-catalog", body, { signal });
  if (result.error) return result;
  if (!Array.isArray(result.data?.data)) {
    return { error: { status: "CUSTOM_ERROR", error: "The VTU catalog returned an invalid response." } };
  }
  return { data: result.data.data };
}

export function buildPublicVtuCatalogEndpoints(builder) {
  return {
    getPublicVtuBranches: builder.query({
      async queryFn(_arg, api) {
        return invokeCatalog({ action: "branches" }, api.signal);
      },
      keepUnusedDataFor: 300,
    }),
    getPublicVtuSemesters: builder.query({
      async queryFn({ branchId }, api) {
        return invokeCatalog({ action: "semesters", branchId }, api.signal);
      },
      providesTags: ["SubjectCatalog"],
      keepUnusedDataFor: 300,
    }),
    getPublicVtuSubjects: builder.query({
      async queryFn({ branchId, semester, search = "" }, api) {
        return invokeCatalog({ action: "subjects", branchId, semester, search }, api.signal);
      },
      providesTags: ["SubjectCatalog"],
      keepUnusedDataFor: 120,
    }),
  };
}
