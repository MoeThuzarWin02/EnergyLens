
import React from "react";
import "./RatingBadge.css";

const RATING_CLASSES = {
  Excellent: "rating-excellent",
  Good: "rating-good",
  Moderate: "rating-moderate",
  "Needs Improvement": "rating-needs-improvement",
};

export default function RatingBadge({ rating }) {
  const className =
    RATING_CLASSES[rating] || "rating-unknown";

  return (
    <span
      className={`epi-rating-badge ${className}`}
      title={`Energy Performance: ${rating || "Unrated"}`}
    >
      <span className="rating-dot"></span>
      {rating || "Unrated"}
    </span>
  );
}
