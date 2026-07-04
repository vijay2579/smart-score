import { useMemo } from "react";
import { getWatermarkStyle } from "../../config/contentWatermark";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/core/ContentWatermark.scss";

/**
 * Diagonal tiled overlay — does not block clicks. Text comes from
 * `src/config/contentWatermark.js` (swap brand to your website later).
 */
export default function ContentWatermark({ className = "", opacity }) {
  const { user } = useAuth();
  const style = useMemo(
    () => getWatermarkStyle(user, opacity != null ? { opacity } : undefined),
    [user?.email, user?.id, opacity],
  );

  return (
    <div
      className={`content-watermark${className ? ` ${className}` : ""}`}
      style={style}
      aria-hidden="true"
    />
  );
}
