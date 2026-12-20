import * as m from "@shared/i18n/messages.generated";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { standInVoice } from "./readerVoice";
import { answerStack, bodyDrawn, stageAtRest } from "./stack";
import { openWindow } from "./window";

/**
 * The captain's "we need tts on all my note cards too": a merge-story note, the
 * saved story of a change that merged on its own, carries the card's play
 * button and is read aloud from its title through its story's sections.
 */
const TITLE = "Two episode-lines tests check what they were written for";
const WHY = "Two tests in the episode-lines file failed on main.";
const CHANGED = "Nothing changes in a creator's video: only tests change.";

test("a merge-story note card carries the play button and is read from its title through its story", async () => {
  const stand = standInVoice();
  try {
    const home = subscribed(await seededHome({ title: TITLE, why: WHY, changed: CHANGED }));
    const bridge = fakeBridge(home);
    answerStack(bridge, home);
    await page.viewport(1280, 900);
    await openWindow(bridge);
    await expect.element(page.getByRole("region", { name: TITLE, exact: true })).toBeVisible();
    await bodyDrawn(TITLE);
    await stageAtRest();

    const play = page.getByRole("button", { name: m.uiCardReadAloud(), exact: true });
    await expect.element(play).toBeVisible();
    const { followCardReader, useReader } = await import("../../src/renderer/src/cards/cardReader");
    followCardReader();
    await play.click();
    await expect.poll(() => stand.spoken.at(-1)?.text).toBe(TITLE);
    const said: string[] = [];
    for (let at = 0; at < 40 && useReader.getState().phase === "reading"; at += 1) {
      stand.spoken.at(-1)?.end();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const last = stand.spoken.at(-1)?.text;
      if (last && said.at(-1) !== last) said.push(last);
    }
    expect(said).toContain(WHY);
    expect(said).toContain(CHANGED);
    // Each label of the risk chart is its own sentence: none runs two labels together.
    expect(
      said.filter(
        (sentence) => sentence.includes(m.riskBlast()) && sentence.includes(m.riskBehavior()),
      ),
    ).toEqual([]);
    expect(said).toContain(m.riskBlast());
  } finally {
    stand.restore();
  }
});
