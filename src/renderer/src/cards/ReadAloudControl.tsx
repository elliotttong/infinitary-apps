import * as m from "@shared/i18n/messages.generated";
import { READ_SPEED_MAX, READ_SPEED_MIN, READ_SPEED_STEP } from "@shared/preferences";
import "../ambient/soundControl.css";
import "./cardReader.css";
import { menuKeys, NameArrow, PillRange, usePill } from "../ambient/pill";
import { useCommandKeys } from "../app/keyHints";
import { useShellStore } from "../app/store";
import { IconButton } from "../design";
import { playShownCard, stepReader, useReader } from "./cardReader";
import { steppedReadSpeed, useVoiceListAsk } from "./readerControl";

// Lucide `speech`, with the sound button's 1.5 stroke.
const MARK = (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.77 5.77 0 0 1 .029 2.758L2 20" />
    <path d="M19.8 17.8a7.5 7.5 0 0 0 .003-10.6" />
    <path d="M17 15a3.5 3.5 0 0 0-.025-4.975" />
  </svg>
);

const step = (path: string) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);
const ICONS = {
  back: step("m15 18-6-6 6-6"),
  next: step("m9 18 6-6-6-6"),
  more: step("m6 9 6 6 6-6"),
};

const bigMark = (path: string) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);
const PAUSE_MARK = bigMark("M10 5v14M14 5v14");
const PLAY_MARK = bigMark("M7 5l11 7-11 7z");

const clearVoiceListAsk = () => useVoiceListAsk.setState({ asked: false });

const speedWords = (speed: number) => m.shellReadAloudSpeedValue({ speed: String(speed) });

/**
 * The card's play button (docs/read-aloud.md), drawn in the card's corner
 * before Find: a press reads this card from its first sentence, pauses it
 * while it reads and carries on while it is paused. Resting the pointer on
 * it, or Tab to it, or the arrow beside it, opens a panel under the corner
 * with the voice and the speed; while it reads, Back and Next by sentence
 * sit beside the button and the panel shows the count; the voice and speed are kept as last played.
 */
export function ReadAloudControl() {
  const speed = useShellStore((s) => s.readSpeed);
  const setSpeed = useShellStore((s) => s.setReadSpeed);
  const setVoice = useShellStore((s) => s.setReadVoice);
  const error = useShellStore((s) =>
    s.appearanceError?.choice === "readSpeed" || s.appearanceError?.choice === "readVoice"
      ? s.appearanceError.message
      : undefined,
  );
  const { phase, index, count, voices, voice, available } = useReader();
  const reading = phase === "reading" || phase === "paused";
  const asked = useVoiceListAsk((s) => s.asked);
  const pill = usePill(asked, clearVoiceListAsk);
  const { open, listOpen, button, list } = pill;
  const keys = useCommandKeys("reader.toggle");
  const backKeys = useCommandKeys("reader.previous");
  const nextKeys = useCommandKeys("reader.next");
  const voiceName =
    voices.find((each) => each.id === voice)?.name ?? m.settingsSoundReadVoiceBest();
  const label =
    phase === "reading"
      ? m.shellReadAloudPause()
      : phase === "paused"
        ? m.shellReadAloudCarryOn()
        : m.uiCardReadAloud();
  return (
    <div
      data-reader-control=""
      data-reading={phase === "reading" || undefined}
      {...pill.group((up) => setSpeed(steppedReadSpeed(speed, up ? 1 : -1)))}
    >
      {reading && (
        <>
          <IconButton
            size={22}
            label={m.shellReadAloudBack()}
            {...backKeys}
            onClick={() => stepReader(-1)}
          >
            {ICONS.back}
          </IconButton>
          <IconButton
            size={22}
            label={m.shellReadAloudNext()}
            {...nextKeys}
            onClick={() => stepReader(1)}
          >
            {ICONS.next}
          </IconButton>
        </>
      )}
      <IconButton
        ref={button}
        label={label}
        {...keys}
        off={!available}
        restWords={error ?? (!available ? m.shellReadAloudNoVoice() : undefined)}
        tone={phase === "reading" ? "accent" : "neutral"}
        onClick={() => playShownCard()}
      >
        {phase === "reading" ? PAUSE_MARK : phase === "paused" ? PLAY_MARK : MARK}
      </IconButton>
      <IconButton
        size={22}
        label={m.uiCardReadAloudOptions()}
        aria-expanded={open}
        data-reader-options=""
        onClick={pill.toggle}
      >
        {ICONS.more}
      </IconButton>
      <div className="ambient-volume-reveal" data-open={open || undefined} inert={!open}>
        <div className="ambient-volume-pill">
          {reading && (
            <span className="ambient-volume-percent" data-reader-count="">
              {m.shellReadAloudCount({ current: String(index + 1), total: String(count) })}
            </span>
          )}
          <button
            {...pill.nameButton}
            type="button"
            className="ambient-style-name"
            data-reader-voice-name=""
            aria-haspopup="menu"
            aria-expanded={listOpen}
            aria-label={m.shellReadAloudVoiceNamed({ name: voiceName })}
          >
            <span>{voiceName}</span>
            <NameArrow />
          </button>
          {listOpen && (
            <VoiceList ref={list} voices={voices} chosen={voice} onPick={(id) => setVoice(id)} />
          )}
          <span className="ambient-pill-rule" aria-hidden="true" />
          <PillRange
            value={speed}
            min={READ_SPEED_MIN}
            max={READ_SPEED_MAX}
            step={READ_SPEED_STEP}
            label={m.shellReadAloudSpeed()}
            text={speedWords(speed)}
            onChange={setSpeed}
          />
        </div>
      </div>
    </div>
  );
}

/** The computer's own voices in the app's language, as the sound button's style list shows its styles. */
function VoiceList({
  ref,
  voices,
  chosen,
  onPick,
}: {
  ref: React.Ref<HTMLDivElement>;
  voices: { id: string; name: string; lang: string }[];
  chosen: string;
  onPick: (id: string) => void;
}) {
  return (
    <div
      ref={ref}
      className="ambient-style-list"
      role="menu"
      aria-label={m.shellReadAloudVoices()}
      data-reader-voice-list=""
      onKeyDown={menuKeys}
    >
      <div className="ambient-style-groups">
        <div className="ambient-style-rows">
          {voices.map((voice) => (
            <button
              key={voice.id}
              type="button"
              role="menuitemradio"
              className="ambient-style-row"
              aria-checked={voice.id === chosen}
              tabIndex={voice.id === chosen ? 0 : -1}
              data-reader-voice-option={voice.id}
              onClick={() => onPick(voice.id)}
            >
              <span>{voice.name}</span>
              <svg
                className="ambient-style-on"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M5 12.5l4.5 4.5L19 7.5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
