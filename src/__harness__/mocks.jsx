// Temporary harness mocks for cross-device testing of the profile page.
// Not imported by the real app.
import { useCallback, useMemo, useState } from "react";

const COLLEGES = Array.from({ length: 40 }, (_, i) => ({
  id: `c${i}`,
  name: [
    "BMS Institute of Technology and Management",
    "Dayananda Sagar College of Engineering",
    "Ramaiah Institute of Technology",
    "RV College of Engineering",
    "Sir M Visvesvaraya Institute of Technology",
    "PES University, Ring Road Campus",
    "University Visvesvaraya College of Engineering",
  ][i % 7] + ` ${Math.floor(i / 7) + 1}`,
  short_name: `SHORT${i}`,
  city: ["Bengaluru", "Mysuru", "Belagavi"][i % 3],
  kea_code: `E${100 + i}`,
}));
const UNI = [{ id: "u1", name: "Visvesvaraya Technological University", short_name: "VTU" }];
const PROG = [{ id: "p1", name: "B.E.", code: "BE" }];
const BRANCH = [
  { id: "b1", name: "Computer Science and Engineering", code: "CSE" },
  { id: "b2", name: "Electronics and Communication", code: "EC" },
];
const SEMS = Array.from({ length: 8 }, (_, i) => ({ value: i + 1, label: `Semester ${i + 1}` }));

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

export function collegeLabel(c) {
  return c?.name ?? "";
}

export function useAuth() {
  const [profile] = useState({
    first_name: "Ashwini",
    last_name: "D N",
    college_id: "c2",
    college: COLLEGES[2],
    college_other_name: null,
    university_id: "3ab5faeb-746d-471e-a626-bfa79ce126b3",
    university: UNI[0],
    program_id: "a4f19e30-8dea-42ba-9f6c-8731daf3eae8",
    program: PROG[0],
    branch_id: "b1",
    branch: BRANCH[0],
    current_sem: 5,
    phone: "9876543210",
  });
  const saveStudentDetails = useCallback(async (d) => {
    await delay(200);
    window.__savedPayload = d;
    return { ...d };
  }, []);
  return { profile, user: { id: "u-test" }, saveStudentDetails, error: null, clearError: () => {} };
}

export function useToast() {
  return useMemo(() => ({ showToast: () => {} }), []);
}

export default function useStudentDetailsCatalogMock() {
  const [universityId] = useState("3ab5faeb-746d-471e-a626-bfa79ce126b3");
  const [programId] = useState("a4f19e30-8dea-42ba-9f6c-8731daf3eae8");
  return {
    loadingCatalog: false,
    catalogError: null,
    setCatalogError: () => {},
    fetchColleges: async (q = "") => {
      await delay(150);
      const t = q.trim().toLowerCase();
      return t ? COLLEGES.filter((c) => c.name.toLowerCase().includes(t)) : COLLEGES.slice(0, 15);
    },
    fetchUniversityOptions: async () => UNI,
    fetchProgramOptions: async () => PROG,
    fetchBranchOptions: async () => BRANCH,
    fetchSemesterOptions: async () => SEMS,
    initCatalogFromProfile: () => {},
    universityId,
    programId,
  };
}
