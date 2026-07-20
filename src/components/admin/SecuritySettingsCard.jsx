import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";
import { SECURITY_DEFAULTS } from "../../config/securityDefaults";

function LockDevicesIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14v2" />
    </svg>
  );
}

function settingsEqual(a, b) {
  return Number(a.maxRegisteredDevices) === Number(b.maxRegisteredDevices);
}

export default function SecuritySettingsCard({ settings, onSave, isSaving, className = "" }) {
  const initial = settings ?? SECURITY_DEFAULTS;
  const [maxRegisteredDevices, setMaxRegisteredDevices] = useState(String(initial.maxRegisteredDevices));
  const [prevSettings, setPrevSettings] = useState(initial);

  if (settings && settings !== prevSettings) {
    setPrevSettings(settings);
    setMaxRegisteredDevices(String(settings.maxRegisteredDevices));
  }

  const numericValue = Number(maxRegisteredDevices);
  const isValid = maxRegisteredDevices !== "" && !Number.isNaN(numericValue) && numericValue >= 1 && numericValue <= 20;

  const nextSettings = {
    maxRegisteredDevices: numericValue,
  };
  const isDirty = isValid && !settingsEqual(nextSettings, initial);

  function handleReset() {
    setMaxRegisteredDevices(String(initial.maxRegisteredDevices));
  }

  return (
    <AdminSettingsCard
      tone="indigo"
      icon={LockDevicesIcon}
      title="Login & devices"
      description="Control how many browsers or devices each student account may register before new sign-ins are blocked."
      className={className}
    >
      <div className="space-y-4 px-5 py-4">
        <AdminNumberField
          id="security-max-devices"
          label="Max registered devices"
          hint="Each account can register up to this many devices. Admins are exempt. Range: 1–20."
          value={maxRegisteredDevices}
          onChange={(event) => setMaxRegisteredDevices(event.target.value)}
        />

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="flex-1" />
          <AppButton
            type="button"
            size="sm"
            className="w-auto px-5"
            onClick={() => onSave(nextSettings)}
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
          {isDirty ? (
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              className="w-auto px-4"
              onClick={handleReset}
              disabled={isSaving}
            >
              Reset
            </AppButton>
          ) : null}
        </div>
      </div>
    </AdminSettingsCard>
  );
}
