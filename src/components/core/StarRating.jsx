import "../../styles/core/StarRating.scss";

export default function StarRating({ value = 0, onChange, disabled = false, size = "md" }) {
  const stars = [1, 2, 3, 4, 5];

  return (
    <div
      className={`star-rating star-rating--${size}${disabled ? " star-rating--disabled" : ""}`}
      role={disabled ? "img" : "radiogroup"}
      aria-label={disabled ? `${value} out of 5 stars` : "Rate from 1 to 5 stars"}
    >
      {stars.map((star) => {
        const filled = star <= value;
        return (
          <button
            key={star}
            type="button"
            className={`star-rating__star${filled ? " star-rating__star--filled" : ""}`}
            onClick={() => !disabled && onChange?.(star)}
            disabled={disabled}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            aria-pressed={!disabled && value === star}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
