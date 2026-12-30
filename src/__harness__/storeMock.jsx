// Temporary harness mock of the contentApi hooks used by AdminUsersPage.
const rows = [
  { id: "u1", full_name: "Ashwini D N", phone: "9876543210", current_sem: 5, is_verified: true, is_admin: false, created_at: "2026-12-01T10:00:00Z", university: { name: "Visvesvaraya Technological University" }, program: { name: "B.E." }, branch: { name: "Computer Science and Engineering" }, college: { canonical_name: "Dayananda Sagar College of Engineering" }, devices: [{ label: "iPhone 13", isActive: true, lastActiveAt: "2026-12-16T10:00:00Z" }], credits: 7 },
  { id: "u2", full_name: "Ravi Kumar", phone: "9000000001", current_sem: 3, is_verified: false, is_admin: false, created_at: "2026-12-02T10:00:00Z", university: null, program: null, branch: null, college: null, devices: [], credits: 0 },
  { id: "u3", full_name: "Admin One", phone: "9000000002", current_sem: null, is_verified: true, is_admin: true, created_at: "2026-12-03T10:00:00Z", university: null, program: null, branch: null, college: null, devices: [], credits: 0 },
];
export const useGetAdminUsersQuery = () => ({ data: { rows, totalCount: 3 }, isLoading: false, isFetching: false, isError: false });
export const useGetSecuritySettingsQuery = () => ({ data: { maxRegisteredDevices: 3 } });
export const useGrantAdminSearchCreditsMutation = () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }];
export const useResetUserDevicesMutation = () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }];
