import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import type { ChangePresentation } from "@shared/changePresentation";
import { presentationCardBody } from "../../../src/core/forge/presentation";
import { appPathsFor, crewmateCardPicturesDir } from "../../../src/core/paths";
import { stageChangePresentation } from "../../../src/core/pi/changePresentation";
import { CardStore } from "../../../src/core/storage/cardStore";
import { openDatabase } from "../../../src/core/storage/db";
import type { HomeRead } from "../browserFreshHome";

const TASK_ID = "card-reader-story";
const CARD_ID = "card-reader-story-note";

type Words = { title: string; why: string; changed: string };

/** The card's thread, read when the card shows. */
export const asked: HomeRead[] = [["inf:cards:thread", [CARD_ID]]];

/**
 * A story note of a task that merged on its own: the saved story the host
 * draws as the card's body, on a crewmate's card with a risk and no actions,
 * which is what a captain's merge-story notes are.
 */
export default async function seed(userDataDir: string, words: Words): Promise<void> {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const dir = crewmateCardPicturesDir(appPathsFor(userDataDir), TASK_ID);
  mkdirSync(dir, { recursive: true });
  const shown = (name: string) => ({
    path: `release-notes/pictures/${name}.webp`,
    alt: name.replaceAll("-", " "),
    inspected: true as const,
    captureHead: head,
  });
  const risk = {
    blast: { level: "low", why: "One test file" },
    behavior: { level: "low", why: "Nothing a person sees" },
    undo: { level: "low", why: "A revert restores it" },
    evidence: { level: "low", why: "The tests ran" },
    sensitivity: { level: "low", why: "No sign-in or data" },
    novelty: { level: "low", why: "Edits existing tests" },
    deps: { level: "low", why: "Nothing added" },
  } as const;
  const staged = await stageChangePresentation(
    {
      title: words.title,
      base: head,
      head,
      publishable: true,
      why: [words.why],
      whatChanged: [words.changed],
      before: ["The suite left the file out."],
      after: ["The suite runs the file again."],
      checked: [{ check: "The two tests", result: "Both pass." }],
      verification: ["Ran the two tests."],
      views: [
        {
          id: "view-1",
          kind: "changed" as const,
          caption: "The suite's list",
          before: [shown("read-cards-aloud-dark")],
          after: [{ ...shown("read-cards-aloud-light"), faults: [] }],
        },
      ],
      risk,
      requiredActions: [],
      unfinished: [],
      projectText: "",
    },
    { taskId: TASK_ID, worktree: process.cwd(), dir },
  );
  const story: ChangePresentation = {
    ...staged,
    title: words.title,
    version: 1,
    taskId: TASK_ID,
    revision: 1,
    destination: {
      host: "github.com",
      projectId: 1,
      fullName: "octo/meterlab",
      visibility: "private",
    },
  };
  const db = openDatabase(userDataDir);
  try {
    new CardStore(db).upsert({
      id: CARD_ID,
      title: words.title,
      author: "crewmate",
      meta: "crewmate",
      priority: 20,
      status: "ready",
      createdAt: Date.now(),
      body: presentationCardBody(story),
      pictures: story.pictures,
      risk: { declared: risk },
      actions: [],
    });
  } finally {
    db.close();
  }
}
