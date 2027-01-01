"use client";

import { useState, type ReactNode } from "react";
import { TiltCard } from "@/components/ui/tilt-card";
import type { ReviewRating } from "@/lib/srs/types";
import { RATING_META } from "./rating-controls";

interface SwipeToRateProps {
  revealed: boolean;
  busy: boolean;
  onRate: (rating: ReviewRating) => void;
  children: ReactNode;
}

/**
 * Lets a revealed card be swiped right for Good or left for Again, through the
 * same onRate as the rating buttons. All four ratings stay on the buttons.
 */
export function SwipeToRate({
  revealed,
  busy,
  onRate,
  children,
}: SwipeToRateProps) {
  // A swiped card stays enabled while it saves: turning TiltCard off would
  // snap it back to the centre before the next card arrives.
  const [swiped, setSwiped] = useState(false);
  return (
    <TiltCard
      enabled={revealed && (!busy || swiped)}
      onSwipe={(direction) => {
        if (busy) return;
        setSwiped(true);
        onRate(direction === "right" ? "good" : "again");
      }}
      leftLabel={RATING_META.again.label}
      rightLabel={RATING_META.good.label}
    >
      {children}
    </TiltCard>
  );
}
