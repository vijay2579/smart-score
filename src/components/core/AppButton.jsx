// Shared button — wraps the `.app-btn` system from _buttons.scss so
// primary / secondary / outline / link styles stay consistent app-wide.
const VARIANTS = {
  primary: "app-btn--primary",
  secondary: "app-btn--secondary",
  outline: "app-btn--outline",
  link: "app-btn--link",
  filter: "app-btn--filter",
  danger: "app-btn--danger",
};

const SIZES = {
  sm: "app-btn--sm",
  xs: "app-btn--xs",
};

export default function AppButton({
  variant = "primary",
  size,
  fullWidth = false,
  pill = false,
  active = false,
  className = "",
  type = "button",
  ...rest
}) {
  const classes = [
    "app-btn",
    VARIANTS[variant] ?? VARIANTS.primary,
    size && SIZES[size],
    fullWidth && "w-full",
    pill && "rounded-full",
    variant === "filter" && active && "app-btn--filter-active",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <button type={type} className={classes} {...rest} />;
}
