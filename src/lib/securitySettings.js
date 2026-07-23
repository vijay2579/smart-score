import { SECURITY_DEFAULTS } from "../config/securityDefaults";

export function normalizeSecuritySettings(row) {
  return {
    maxRegisteredDevices: Number(
      row?.max_registered_devices ?? SECURITY_DEFAULTS.maxRegisteredDevices,
    ),
  };
}
