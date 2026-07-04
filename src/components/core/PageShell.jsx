import { PAGE_SHELL } from "../../styles/ui";

export default function PageShell({ children, className = "" }) {
  const shellClass = [PAGE_SHELL, className].filter(Boolean).join(" ");

  return <div className={shellClass}>{children}</div>;
}
