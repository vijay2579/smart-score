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
      compact
      title="Login & devices"
      description="Max devices per student account (1–20)"
      minimizedDescription={`Max devices: ${initial.maxRegisteredDevices}`}
      className={className}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[12px]">
        <AdminNumberField
          id="security-max-devices"
          compact
          label="Max devices"
          min={1}
          max={20}
          value={maxRegisteredDevices}
          onChange={(event) => setMaxRegisteredDevices(event.target.value)}
        />
        <span className="text-[10px] text-slate-400">Admins exempt · range 1–20</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <AppButton
            type="button"
            size="xs"
            className="h-6 w-auto px-2.5 text-[10px]"
            onClick={() => onSave(nextSettings)}
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
          {isDirty ? (
            <AppButton
              type="button"
              variant="secondary"
              size="xs"
              className="h-6 w-auto px-2 text-[10px]"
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
