import { studentPageRead } from "../../../utils/studentPageRead";

// Read only existing official syllabus text; this never extracts or processes PDFs.
export function buildVtuSyllabusEndpoints(builder) {
  return {
    getVtuSyllabusList: builder.query({
      queryFn(scheme, api) { return studentPageRead({ action: "syllabusList", scheme: Number(scheme) }, api.signal); },
    }),
    getVtuSyllabusContent: builder.query({
      queryFn(id, api) { return studentPageRead({ action: "syllabusContent", id }, api.signal); },
    }),
  };
}
