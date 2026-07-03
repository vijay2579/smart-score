import { PAGE_SHELL } from "../../styles/ui";
import AiPredictionNotice from "./AiPredictionNotice";

export default function PageShell({ children, className = "" }) {
  const shellClass = [PAGE_SHELL, className].filter(Boolean).join(" ");

  return (
    <div className={shellClass}>
      <AiPredictionNotice />
      {children}
    </div>
  );
}
