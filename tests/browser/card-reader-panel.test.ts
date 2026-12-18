import * as m from "@shared/i18n/messages.generated";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EDGE_KEY_STEP } from "../../src/renderer/src/app/stage/CardEdges";
import { CARD_DRAG_MIN } from "../../src/renderer/src/cards/cardGeometry";
import { fakeBridge } from "./bridge";
import { seededHome, subscribed } from "./freshHome";
import { standInVoice } from "./readerVoice";
import { answerStack, bodyDrawn, stageAtRest } from "./stack";
import { openWindow } from "./window";

const TITLE = "Add a keyboard command to the catalog";
const BODY = "<p>Every feature works from the keyboard. A new command joins the catalog.</p>";

/**
 * The review of the card's play button: the reader's panel and its voice list sit
 * inside the card, whose surfaces hide what runs past them, so a long list and a
 * long voice name must stay within a card as narrow as one is dragged (480 px) and a step or two wider (544 px; a key press moves both edges by 16 px).
 * The arrow beside the button opens the panel, Back and Next stand beside the
 * button while it reads, and Escape stops the reading (docs/read-aloud.md).
 */
test("the panel and a long voice list stay inside a 480 and a 544 px card, Back and Next sit beside the button while it reads and Escape stops it", async () => {
  const stand = standInVoice(40);
  try {
    const home = subscribed(await seededHome({ title: TITLE, body: BODY }));
    const bridge = fakeBridge(home);
    answerStack(bridge, home);
    await page.viewport(1280, 900);
    await openWindow(bridge);
    await expect.element(page.getByRole("region", { name: TITLE, exact: true })).toBeVisible();
    await bodyDrawn(TITLE);
    await stageAtRest();
    const { followCardReader, useReader } = await import("../../src/renderer/src/cards/cardReader");
    followCardReader();

    const layer = document.querySelector("[data-card-layer]") as Element;
    const edge = document.querySelector<HTMLElement>('[data-card-layer] [data-card-edge="right"]');
    if (!edge) throw new Error("The shown card drew no right edge");
    edge.focus();
    await userEvent.keyboard("{Home}");
    await expect.poll(() => layer.getBoundingClientRect().width).toBeCloseTo(CARD_DRAG_MIN, 0);
    await stageAtRest();

    const control = layer.querySelector("[data-reader-control]") as HTMLElement;
    const inside = (element: Element) => {
      const box = element.getBoundingClientRect();
      const surface = layer.querySelector("[data-card-head]")?.closest("section");
      if (!surface) throw new Error("The shown card drew no surface");
      const card = surface.getBoundingClientRect();
      return (
        box.left >= card.left - 0.5 &&
        box.right <= card.right + 0.5 &&
        box.bottom <= card.bottom + 0.5
      );
    };
    const arrow = page.getByRole("button", { name: m.uiCardReadAloudOptions(), exact: true });
    const panel = control.querySelector(".ambient-volume-reveal") as HTMLElement;

    // Back and Next appear beside the button only while a card is being read.
    expect(control.querySelector(`[aria-label="${m.shellReadAloudBack()}"]`)).toBeNull();
    // Moving the card's edge takes focus from the panel and shuts it, so each width opens it again.
    const open = async () => {
      if (!panel.hasAttribute("data-open")) await arrow.click();
      await expect.poll(() => panel.hasAttribute("data-open")).toBe(true);
      const name = control.querySelector("[data-reader-voice-name]") as HTMLElement;
      if (!control.querySelector("[data-reader-voice-list]")) name.click();
      await expect.poll(() => control.querySelector("[data-reader-voice-list]")).not.toBeNull();
      return { name, list: control.querySelector("[data-reader-voice-list]") as HTMLElement };
    };
    for (const width of [CARD_DRAG_MIN, CARD_DRAG_MIN + 2 * 2 * EDGE_KEY_STEP]) {
      if (layer.getBoundingClientRect().width < width - 1) {
        edge.focus();
        for (let step = 0; step < 2; step += 1) await userEvent.keyboard("{ArrowRight}");
        await expect.poll(() => layer.getBoundingClientRect().width).toBeCloseTo(width, 0);
        await stageAtRest();
      }
      const { name, list } = await open();
      expect(list.querySelectorAll("[data-reader-voice-option]")).toHaveLength(41);
      expect(
        inside(panel.querySelector(".ambient-volume-pill") as Element),
        `the panel in a ${width} px card`,
      ).toBe(true);
      expect(inside(list), `the voice list in a ${width} px card`).toBe(true);
      expect(inside(name), `the long voice name in a ${width} px card`).toBe(true);
      const rows = list.querySelector(".ambient-style-groups") as HTMLElement;
      expect(rows.scrollHeight, "a list longer than its room scrolls").toBeGreaterThan(
        rows.clientHeight,
      );
    }

    // The arrow closes the panel again.
    await arrow.click();
    await expect.poll(() => panel.hasAttribute("data-open")).toBe(false);

    await page.getByRole("button", { name: m.uiCardReadAloud(), exact: true }).click();
    await expect.poll(() => useReader.getState().phase).toBe("reading");
    const back = page.getByRole("button", { name: m.shellReadAloudBack(), exact: true });
    const next = page.getByRole("button", { name: m.shellReadAloudNext(), exact: true });
    await expect.element(back).toBeVisible();
    expect(inside(back.element())).toBe(true);
    expect(inside(next.element())).toBe(true);
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => useReader.getState().phase).toBe("idle");
    expect(control.querySelector(`[aria-label="${m.shellReadAloudBack()}"]`)).toBeNull();

    // With Play cards automatically on, Escape ends the reading but the reader keeps the
    // card and waits for the next one: the card is not read again from its first sentence.
    const { useShellStore } = await import("../../src/renderer/src/app/store");
    useShellStore.setState({ readAloud: true });
    await expect.poll(() => useReader.getState().phase).toBe("reading");
    await expect.poll(() => stand.spoken.length).toBeGreaterThan(0);
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => useReader.getState().phase).toBe("waiting");
    const said = stand.spoken.length;
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(useReader.getState().phase).toBe("waiting");
    expect(stand.spoken.length).toBe(said);

    // A card played by hand with the switch off, then the switch turned on while it reads:
    // Escape keeps the card and waits, as when the switch was on from the start.
    useShellStore.setState({ readAloud: false });
    await expect.poll(() => useReader.getState().phase).toBe("idle");
    await page.getByRole("button", { name: m.uiCardReadAloud(), exact: true }).click();
    await expect.poll(() => useReader.getState().phase).toBe("reading");
    useShellStore.setState({ readAloud: true });
    await expect.poll(() => stand.spoken.length).toBeGreaterThan(said);
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => useReader.getState().phase).toBe("waiting");
    const saidAgain = stand.spoken.length;
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(useReader.getState().phase).toBe("waiting");
    expect(stand.spoken.length).toBe(saidAgain);
  } finally {
    stand.restore();
  }
});
