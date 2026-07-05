import { BANNER_ERROR, BANNER_SUCCESS, BANNER_WARNING } from "../../styles/ui";

const VARIANT_CLASS = {
  error: BANNER_ERROR,
  warning: BANNER_WARNING,
  success: BANNER_SUCCESS,
};

export default function Banner({ variant = "error", children, className = "" }) {
  if (!children) return null;
  return <div className={`${VARIANT_CLASS[variant] ?? VARIANT_CLASS.error} ${className}`.trim()}>{children}</div>;
}
