import { SECURITY_DEFAULTS } from "../config/securityDefaults";

export function normalizeSecuritySettings(row) {
  return {
    maxRegisteredDevices: Number(
      row?.max_registered_devices ?? SECURITY_DEFAULTS.maxRegisteredDevices,
    ),
  };
}

export function validateSecuritySettings(settings) {
  const value = Number(settings.maxRegisteredDevices);
  if (Number.isNaN(value) || value < 1 || value > 20) {
    return { ok: false, message: "Max registered devices must be between 1 and 20." };
  }

  return { ok: true };
}
