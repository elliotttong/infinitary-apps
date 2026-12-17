import type React from "react";
import { createContext, useContext } from "react";

/**
 * The card's Read aloud control, lent by the stage to the card it shows
 * wherever it also lends Find (`CardFindContext`): the play button, which
 * pauses and resumes while it reads, with the pill holding the voice and the
 * speed (docs/read-aloud.md). The window draws it, so this design module
 * keeps no reader state; a card with no control lent draws none.
 */
export const CardReadContext = createContext<React.ReactNode | null>(null);

/** The play button just before Find in the card's corner. */
export function CardReadButton() {
  return useContext(CardReadContext);
}
