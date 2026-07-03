import { useLocation } from "react-router-dom";
import { getAiPageNotice } from "../../constants/aiPageNotices";
import "../../styles/core/AiPredictionNotice.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

export default function AiPredictionNotice() {
  const { pathname } = useLocation();
  const notice = getAiPageNotice(pathname);

  if (!notice) return null;

  return (
    <section className="ai-prediction-notice" aria-label="AI disclosure">
      <span className="ai-prediction-notice__badge">
        <SparkleIcon className="ai-prediction-notice__sparkle" />
        {notice.badge}
      </span>
      <h2 className="ai-prediction-notice__title">{notice.title}</h2>
      <p className="ai-prediction-notice__message">{notice.message}</p>
    </section>
  );
}
