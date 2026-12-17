import { type ElectronApplication, expect, type Page, test } from "@playwright/test";
import * as m from "../../src/shared/i18n/messages.generated";
import { DEFAULT_READ_SPEED } from "../../src/shared/preferences";
import { pointsAlong, windowDragAt } from "./dragRegions";
import { launchApp } from "./launch";
import { atRest } from "./layout";
import { SPAWN_PROMPT_MARKER } from "./mockProvider";
import { promptInput } from "./prompt";
import { readSavedData } from "./savedData";
import {
  READ_FIRST,
  READ_PROMPT_MARKER,
  READ_SECOND,
  readAloudCards,
} from "./scenarios/readAloudCards";
import { settingRow } from "./settings";
import { showCard } from "./stack";
import { MAC_ONLY_TAG } from "./tags";
import { commandSearch, pressKey, pressWindowKey } from "./windowKeys";

/**
 * Reading a card aloud (docs/read-aloud.md; the captain's "each card needs a
 * play button. we want the option to play cards automatically, but this
 * should be off by default ... we need ability to pause once its playing ...
 * and we need settings"). The voice is a stand-in speech service that records
 * each sentence and ends it when the journey says, so the journey reads what
 * the person reaches: the card's play button, its pill, the Settings rows and
 * the sentences handed to the voice, never how the speech sounds.
 */

const control = (page: Page) => page.locator("[data-stage-entry='shown'] [data-reader-control]");
const button = (page: Page) => control(page).locator("> button");
const music = (page: Page) => page.evaluate(() => document.documentElement.dataset.ambientMusic);

/** Replaces the window's speech service with one local voice that waits for the journey to end each sentence. */
async function standInVoice(page: Page) {
  await page.evaluate(() => {
    const spoken: { text: string; rate: number }[] = [];
    const ends: (() => void)[] = [];
    const cancels = { n: 0 };
    class Utterance {
      voice: unknown = null;
      rate = 1;
      onend: (() => void) | null = null;
      onboundary: unknown = null;
      onerror: unknown = null;
      constructor(readonly text: string) {}
    }
    const voices = ["Stand-in one", "Stand-in two"].map((name, at) => ({
      name,
      voiceURI: `stand-in-${at}`,
      lang: "en-US",
      localService: true,
      default: at === 0,
    }));
    const service = {
      getVoices: () => voices,
      cancel: () => {
        cancels.n += 1;
      },
      addEventListener: () => {},
      speak: (utterance: Utterance) => {
        spoken.push({ text: utterance.text, rate: utterance.rate });
        ends.push(() => utterance.onend?.());
      },
    };
    Object.defineProperty(window, "speechSynthesis", { value: service, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: Utterance,
      configurable: true,
    });
    Object.assign(window, {
      standIn: { spoken, cancels, endOne: () => ends.pop()?.() },
    });
  });
}

type StandIn = {
  spoken: { text: string; rate: number }[];
  cancels: { n: number };
  endOne: () => void;
};
const cancelCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { standIn: StandIn }).standIn.cancels.n);
const spoken = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { standIn: StandIn }).standIn.spoken.map((s) => s.text),
  );
const spokenRates = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { standIn: StandIn }).standIn.spoken.map((s) => s.rate),
  );
const endSentence = (page: Page) =>
  page.evaluate(() => (window as unknown as { standIn: StandIn }).standIn.endOne());

function savedRead(userDataDir: string) {
  return readSavedData(userDataDir, (db) => {
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get("read-aloud") as
      | { value: string }
      | undefined;
    return row ? JSON.parse(row.value) : undefined;
  });
}

test("a card's play button reads that card with automatic playing off, pauses and resumes it, and keeps the voice and speed", async () => {
  test.setTimeout(90_000);
  let launched = await launchApp({ withMockProvider: true, scenarios: [readAloudCards] });
  const { userDataDir, homeDir } = launched;
  try {
    const { page } = launched;
    // The top bar no longer carries a reader button; the reader lives on each card.
    await expect(page.locator("[data-reader-control]")).toHaveCount(0);
    const input = promptInput(page);
    await input.click();
    await input.fill(`${SPAWN_PROMPT_MARKER} ${READ_PROMPT_MARKER}`);
    await input.press("Enter");
    await showCard(page, READ_FIRST.title);
    await standInVoice(page);

    // Automatic playing is off on a fresh install: the card is not read until its button is pressed.
    await expect(button(page)).toHaveAccessibleName(m.uiCardReadAloud());
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(await spoken(page)).toEqual([]);

    // Pause needs a reading: with nothing read, command search shows it off with its reason.
    const search = commandSearch(page);
    await pressWindowKey(launched.app, "k", ["meta"]);
    await search.field.fill(m.commandReaderPause());
    const pause = search.row("reader.pause");
    await expect(pause).toHaveAttribute("aria-disabled", "true");
    await expect(pause.locator("[data-command-refusal]")).toHaveText(m.refuseNothingIsReading());
    await pressWindowKey(launched.app, "Escape");
    await expect(search.dialog).toHaveCount(0);

    // The music plays until the reader speaks.
    await page.locator("[data-ambient-control] > button").click();
    await expect.poll(() => music(page)).toBe("playing");

    await button(page).click();
    await expect(button(page)).toHaveAccessibleName(m.shellReadAloudPause());
    await expect.poll(() => spoken(page)).toEqual([READ_FIRST.title]);
    await expect.poll(() => music(page)).toBe("hushed");
    // The sentence being said is lit in the card, its first word the current one.
    await expect
      .poll(() =>
        page.evaluate(() => [...(CSS.highlights.get("inf-read-current") ?? [])].map(String)),
      )
      .toEqual([READ_FIRST.title.split(" ")[0]]);

    // The same button pauses, the speech stops and the music carries on; the next press resumes at that sentence.
    const cancelsBefore = await cancelCount(page);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName(m.shellReadAloudCarryOn());
    await expect.poll(() => cancelCount(page)).toBeGreaterThan(cancelsBefore);
    await expect.poll(() => music(page)).toBe("playing");
    const heldAt = (await spoken(page)).length;
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName(m.shellReadAloudPause());
    await expect.poll(async () => (await spoken(page)).length).toBe(heldAt + 1);
    expect((await spoken(page)).at(-1)).toBe(READ_FIRST.title);

    for (const [at, sentence] of READ_FIRST.sentences.entries()) {
      await endSentence(page);
      await expect.poll(() => spoken(page)).toHaveLength(heldAt + 2 + at);
      expect((await spoken(page)).at(-1)).toBe(sentence);
    }

    // The last sentence ends the reading: the button offers to read the card again.
    await endSentence(page);
    await expect(button(page)).toHaveAccessibleName(m.uiCardReadAloud());

    // The pill: speed and voice are the person's choice, kept for the next card and the next launch.
    await button(page).hover();
    const voiceName = control(page).locator("[data-reader-voice-name]");
    await expect(control(page).locator("[data-open]")).toHaveCount(1);
    await voiceName.click();
    await page.locator("[data-reader-voice-option='stand-in-1']").click();
    const speed = control(page).getByRole("slider", { name: m.shellReadAloudSpeed() });
    await pressKey(speed, "ArrowRight");
    await expect
      .poll(() => savedRead(userDataDir))
      .toMatchObject({ voice: "stand-in-1", speed: DEFAULT_READ_SPEED + 0.25 });

    // A new card is not read on its own.
    const rest = (await spoken(page)).length;
    await showCard(page, READ_SECOND.title);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect((await spoken(page)).length).toBe(rest);
    await expect(button(page)).toHaveAccessibleName(m.uiCardReadAloud());

    // Its key plays the shown card at the speed just chosen, and pauses it.
    await pressWindowKey(launched.app, "r", ["meta", "alt"]);
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe(READ_SECOND.title);
    expect((await spokenRates(page)).at(-1)).toBe(DEFAULT_READ_SPEED + 0.25);
    await pressWindowKey(launched.app, "r", ["meta", "alt"]);
    await expect(button(page)).toHaveAccessibleName(m.shellReadAloudCarryOn());
    await expect.poll(() => page.evaluate(() => CSS.highlights.get("inf-read")?.size ?? 0)).toBe(1);

    await launched.close();
    launched = await launchApp({
      withMockProvider: true,
      scenarios: [readAloudCards],
      userDataDir,
      homeDir,
    });
    const again = launched.page;
    await standInVoice(again);
    // Settings holds a Read aloud section: automatic playing is still off, and the speed is the one last played.
    await again.getByRole("button", { name: m.shellTopBarSettings(), exact: true }).click();
    await again.getByRole("tab", { name: m.panelSettingsAppearance(), exact: true }).click();
    await expect(again.getByText(m.settingsReadAloudHeading(), { exact: true })).toBeVisible();
    const row = settingRow(again, "read-aloud").getByRole("switch");
    await expect(row).toHaveAttribute("aria-checked", "false");
    await expect(settingRow(again, "read-speed").getByRole("slider")).toHaveValue(
      String(DEFAULT_READ_SPEED + 0.25),
    );
    await row.click();
    await expect.poll(() => savedRead(userDataDir)).toMatchObject({ on: true });
    await row.click();
    await expect.poll(() => savedRead(userDataDir)).toMatchObject({ on: false });
  } finally {
    await launched.close();
  }
});

/** Turns Settings' Play cards automatically switch on, then returns to the card. */
async function playAutomatically(page: Page) {
  await page.getByRole("button", { name: m.shellTopBarSettings(), exact: true }).click();
  await page.getByRole("tab", { name: m.panelSettingsAppearance(), exact: true }).click();
  await settingRow(page, "read-aloud").getByRole("switch").click();
  await pressKey(
    page.getByRole("tab", { name: m.panelSettingsAppearance(), exact: true }),
    "Escape",
  );
}

/** The system's idle time as the app reads it: untouched for ten minutes, or someone back at the computer. */
function idleTime(app: ElectronApplication, someoneBack: boolean) {
  return app.evaluate(({ powerMonitor }, back) => {
    const since = Date.now();
    powerMonitor.getSystemIdleTime = back
      ? () => Math.floor(((Date.now() - since) % 3_000) / 1_000)
      : () => 600 + Math.floor((Date.now() - since) / 1_000);
  }, someoneBack);
}

/** The Mac telling the app its screens slept, as macOS posts it (tests/e2e/ambient-music.spec.ts). */
function screensSlept(app: ElectronApplication) {
  return app.evaluate(({ systemPreferences }) =>
    systemPreferences.postWorkspaceNotification("NSWorkspaceScreensDidSleepNotification", {}),
  );
}

// Nobody is at the computer, so a card that arrives is held, not spoken into the room.
test("a card that arrives while nobody is at the computer is not read", {
  tag: MAC_ONLY_TAG,
}, async () => {
  test.skip(process.platform !== "darwin", "only a Mac says its screens slept");
  test.setTimeout(90_000);
  const { app, page, close } = await launchApp({
    withMockProvider: true,
    scenarios: [readAloudCards],
    env: { INFINITARY_PRESENCE: "system" },
  });
  try {
    const input = promptInput(page);
    await input.click();
    await input.fill(`${SPAWN_PROMPT_MARKER} ${READ_PROMPT_MARKER}`);
    await input.press("Enter");
    await showCard(page, READ_FIRST.title);
    await standInVoice(page);

    // The Mac running the journey may itself be locked or untouched; start with someone there.
    await app.evaluate(({ powerMonitor }) => powerMonitor.emit("unlock-screen"));
    await idleTime(app, true);
    // The music's player is how the journey sees the app read nobody at the computer.
    await page.locator("[data-ambient-control] > button").click();
    await expect.poll(() => music(page)).toBe("playing");
    await idleTime(app, false);
    await screensSlept(app);
    await expect.poll(() => music(page)).toBe("away");
    await page.mouse.move(640, 500);

    await playAutomatically(page);
    await showCard(page, READ_SECOND.title);
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    expect(await spoken(page)).toEqual([]);

    // Someone is back: the front card is read.
    await idleTime(app, true);
    await expect.poll(() => spoken(page)).toEqual([READ_SECOND.title]);
  } finally {
    await close();
  }
});
