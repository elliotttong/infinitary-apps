import * as m from "@shared/i18n/messages.generated";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { standInVoice } from "./readerVoice";
import { answerStack, bodyDrawn, stageAtRest } from "./stack";
import { openWindow } from "./window";

/**
 * A card's play button (docs/read-aloud.md, "Playing a card"; the captain's
 * "each card needs a play button ... we need ability to pause once its
 * playing", with automatic playing off by default): pressing it reads the
 * card at the front though the automatic switch is off, pauses and carries on
 * from the sentence it stopped at, and stops by itself at the card's end.
 */

const TITLE = "Add a keyboard command to the catalog";
const BODY = "<p>Every feature works from the keyboard. A new command joins the catalog.</p>";

test("a pressed play button reads the card with automatic playing off, pauses, carries on and ends with the card", async () => {
  const stand = standInVoice();
  try {
    const home = subscribed(await seededHome({ title: TITLE, body: BODY }));
    const bridge = fakeBridge(home);
    answerStack(bridge, home);
    await page.viewport(1280, 640);
    await openWindow(bridge);
    await expect.element(page.getByRole("region", { name: TITLE, exact: true })).toBeVisible();
    await bodyDrawn(TITLE);
    await stageAtRest();

    const { useShellStore } = await import("../../src/renderer/src/app/store");
    const { followCardReader, playShownCard, toggleReaderPause, useReader } = await import(
      "../../src/renderer/src/cards/cardReader"
    );
    followCardReader();
    expect(useShellStore.getState().readAloud).toBe(false);
    // Nothing reads on its own while the switch is off.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(stand.spoken).toEqual([]);
    expect(useReader.getState().phase).toBe("idle");

    expect(playShownCard()).toBe(true);
    await expect.poll(() => stand.spoken.at(-1)?.text).toBe(TITLE);
    expect(useReader.getState().phase).toBe("reading");
    stand.spoken.at(-1)?.end();
    await expect
      .poll(() => stand.spoken.at(-1)?.text)
      .toBe("Every feature works from the keyboard.");

    // A second press pauses it and keeps the card; a third carries on at the same sentence.
    expect(playShownCard()).toBe(true);
    expect(useReader.getState().phase).toBe("paused");
    const said = stand.spoken.length;
    expect(toggleReaderPause()).toBe(true);
    await expect.poll(() => stand.spoken.length).toBe(said + 1);
    expect(stand.spoken.at(-1)?.text).toBe("Every feature works from the keyboard.");

    stand.spoken.at(-1)?.end();
    await expect.poll(() => stand.spoken.at(-1)?.text).toBe("A new command joins the catalog.");
    stand.spoken.at(-1)?.end();
    // A card played by hand ends with its reading: the reader is idle, not waiting for the next card.
    await expect.poll(() => useReader.getState().phase).toBe("idle");
  } finally {
    stand.restore();
  }
});
