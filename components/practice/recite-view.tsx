"use client";

import { Undo2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { NameDisplay } from "@/components/learning/name-display";
import { Ornament } from "@/components/learning/ornament";
import {
  SessionFrame,
  sessionCardClass,
} from "@/components/learning/session-frame";
import {
  SessionLoading,
  SessionMessage,
} from "@/components/learning/session-states";
import { Button, ButtonLink } from "@/components/ui/button";
import { useProgress } from "@/hooks/use-progress";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { cn } from "@/lib/cn";
import { NAMES, type DivineName } from "@/lib/content/names";
import {
  isRecitationComplete,
  markRecitation,
  startRecitation,
} from "@/lib/learning/recitation";
import { namesInScope } from "@/lib/learning/sets";
import type { RecitationDraft, RecitationScope } from "@/lib/learning/types";
import {
  nextNumber,
  parseScope,
  reciteHref,
  SCHEDULE_NOTE,
  scopeLabel,
  undoMark,
  unfinished,
} from "./practice-utils";
import { ReciteResult, type ResultSave } from "./recite-result";

const PLACE_ERROR =
  "Your place wasn't saved. You can carry on: it will be tried again with the next Name.";
const NOT_SAVED = "This browser isn't letting the app save your place.";

/** Reads which Names to recite from the address. */
export function ReciteView() {
  const params = useSearchParams();
  const { status } = useProgress();

  if (status === "loading") return <SessionLoading />;

  const scope = parseScope(params);
  if (!scope) {
    return (
      <SessionMessage
        exitHref="/practice"
        title="What would you like to recite?"
        actions={
          <ButtonLink href="/practice" size="lg" block>
            Choose a set
          </ButtonLink>
        }
      >
        <p>Choose eleven Names to begin with, or all 99.</p>
      </SessionMessage>
    );
  }
  return <ReciteScope key={scope} scope={scope} />;
}

/** Protects an unfinished recitation of other Names before starting. */
function ReciteScope({ scope }: { scope: RecitationScope }) {
  const { recitationDraft, saveRecitationDraft } = useProgress();
  // Read once: from here on, this screen is what changes the draft.
  const [draft] = useState(() => unfinished(recitationDraft));
  const [blocked, setBlocked] = useState(
    draft !== null && draft.scope !== scope,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!blocked || !draft) {
    return (
      <Recitation
        scope={scope}
        resumed={draft?.scope === scope ? draft : null}
      />
    );
  }

  const discard = () => {
    setBusy(true);
    setFailed(false);
    saveRecitationDraft(null)
      .then(() => setBlocked(false))
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };

  return (
    <SessionMessage
      exitHref="/practice"
      title="You have an unfinished recitation"
      actions={
        <>
          <ButtonLink href={reciteHref(draft.scope)} size="lg" block>
            Resume at Name {nextNumber(draft)}
          </ButtonLink>
          <Button
            variant="secondary"
            size="lg"
            block
            disabled={busy}
            onClick={discard}
            className="h-auto min-h-14 py-2 whitespace-normal"
          >
            Discard it and recite {scopeLabel(scope)}
          </Button>
        </>
      }
    >
      <p>
        You were reciting {scopeLabel(draft.scope)} and stopped before Name{" "}
        {nextNumber(draft)}. Only one recitation can be kept at a time.
      </p>
      {failed && (
        <p role="alert" className="mt-4 font-medium text-danger">
          It wasn&apos;t discarded. Please try again.
        </p>
      )}
    </SessionMessage>
  );
}

function Recitation({
  scope,
  resumed,
}: {
  scope: RecitationScope;
  resumed: RecitationDraft | null;
}) {
  const { status, preferences, saveRecitationDraft, recordRecitation } =
    useProgress();
  const canSave = status === "ready";
  const [draft, setDraft] = useState(
    () => resumed ?? startRecitation(scope, new Date()),
  );
  const [revealed, setRevealed] = useState(false);
  const [placeError, setPlaceError] = useState(false);
  const [note, setNote] = useState(
    resumed ? `Picking up at Name ${nextNumber(resumed)}.` : "",
  );
  const [resultSave, setResultSave] = useState<ResultSave>("saving");
  // True from the last mark until that result fails to save or a new
  // recitation begins, so one recitation is never recorded twice.
  const recorded = useRef(false);
  // Saves run one at a time, so an older place never overwrites a newer one.
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  const enqueue = (save: () => Promise<void>) => {
    const result = saves.current.then(save);
    saves.current = result.catch(() => {});
    return result;
  };

  const savePlace = (next: RecitationDraft) => {
    if (!canSave) return;
    enqueue(() => saveRecitationDraft(next.position > 0 ? next : null)).then(
      () => setPlaceError(false),
      () => setPlaceError(true),
    );
  };

  const record = (finished: RecitationDraft) => {
    if (recorded.current) return;
    recorded.current = true;
    if (!canSave) {
      setResultSave("unavailable");
      return;
    }
    setResultSave("saving");
    enqueue(() =>
      recordRecitation({ scope: finished.scope, missed: finished.missed }),
    ).then(
      () => setResultSave("saved"),
      () => {
        recorded.current = false;
        setResultSave("failed");
      },
    );
  };

  const mark = (knewIt: boolean) => {
    const next = markRecitation(draft, knewIt);
    setDraft(next);
    setRevealed(false);
    setNote("");
    // The saved place stays at the last Name until the result is stored, so
    // leaving after a failed save loses one mark and not the recitation.
    if (isRecitationComplete(next)) record(next);
    else savePlace(next);
  };

  const undo = () => {
    const previous = undoMark(draft);
    setDraft(previous);
    // Its answer has been seen already, so go straight back to marking it.
    setRevealed(true);
    setNote("Last mark undone.");
    savePlace(previous);
  };

  const restart = () => {
    const fresh = startRecitation(scope, new Date());
    recorded.current = false;
    setDraft(fresh);
    setRevealed(false);
    setPlaceError(false);
    setNote("");
    return fresh;
  };

  if (isRecitationComplete(draft)) {
    return (
      <ReciteResult
        scope={scope}
        missed={draft.missed}
        save={resultSave}
        onRetry={() => record(draft)}
        onAgain={restart}
      />
    );
  }

  const names = namesInScope(scope);
  return (
    <ReciteStep
      key={draft.position}
      name={names[draft.position]}
      previous={names[draft.position - 1]}
      step={draft.position}
      total={names.length}
      revealed={revealed}
      showTransliteration={preferences.showTransliteration}
      status={note || (canSave ? "" : NOT_SAVED)}
      error={placeError ? PLACE_ERROR : null}
      onReveal={() => setRevealed(true)}
      onMark={mark}
      onUndo={undo}
      onStartOver={
        draft.position > 0 && draft === resumed
          ? () => savePlace(restart())
          : undefined
      }
    />
  );
}

interface ReciteStepProps {
  name: DivineName;
  previous: DivineName | undefined;
  step: number;
  total: number;
  revealed: boolean;
  showTransliteration: boolean;
  status: string;
  error: string | null;
  onReveal: () => void;
  onMark: (knewIt: boolean) => void;
  onUndo: () => void;
  onStartOver?: () => void;
}

function ReciteStep({
  name,
  previous,
  step,
  total,
  revealed,
  showTransliteration,
  status,
  error,
  onReveal,
  onMark,
  onUndo,
  onStartOver,
}: ReciteStepProps) {
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => cardRef.current?.focus({ preventScroll: true }), [revealed]);

  const shortcuts = useMemo(() => {
    const map: Record<string, () => void> = {};
    if (revealed) {
      map["1"] = () => onMark(false);
      map["2"] = () => onMark(true);
    } else {
      map.Enter = map[" "] = onReveal;
    }
    return map;
  }, [revealed, onMark, onReveal]);
  useShortcuts(shortcuts);

  return (
    <SessionFrame
      exitHref="/practice"
      label="Recitation"
      step={step}
      total={total}
      status={status}
      error={error}
      controls={
        <div className="flex min-h-11 justify-center gap-1">
          {step > 0 && (
            <Button variant="quiet" size="sm" onClick={onUndo}>
              <Undo2 aria-hidden="true" className="size-4" />
              Undo last mark
            </Button>
          )}
          {onStartOver && (
            <Button variant="quiet" size="sm" onClick={onStartOver}>
              Start over
            </Button>
          )}
        </div>
      }
      footer={
        revealed ? (
          <MarkControls onMark={onMark} />
        ) : (
          <div>
            <Button
              size="lg"
              block
              onClick={(event) => {
                // The second half of a double click on a mark button, which
                // would otherwise reveal the next Name.
                if (event.detail > 1) return;
                onReveal();
              }}
            >
              Reveal Name
            </Button>
            <p className="mt-3 text-center text-xs text-ink-3">
              Say it from memory before you reveal.
              <span className="hidden [@media(hover:hover)]:inline">
                {" "}
                Press Space to reveal.
              </span>
            </p>
          </div>
        )
      }
    >
      <article
        ref={cardRef}
        tabIndex={-1}
        aria-roledescription="recitation card"
        className={sessionCardClass}
      >
        <h1 className="font-serif text-[1.75rem] leading-[1.15] text-ink tabular-nums sm:text-[2rem]">
          Name {name.order}{" "}
          <span className="text-ink-3">of {NAMES.length}</span>
        </h1>
        {revealed ? (
          <>
            <NameDisplay name={name} size="hero" className="mt-4" />
            <Ornament className="my-5" />
            <p className="font-serif text-2xl leading-snug text-balance text-ink">
              {name.shortMeaning}
            </p>
          </>
        ) : (
          <>
            <Ornament className="my-6" />
            <p className="font-serif text-xl text-ink-2 italic">
              Which Name comes {previous ? "next" : "here"}?
            </p>
            {previous && (
              <p className="mt-6 flex flex-wrap items-baseline justify-center gap-x-2 text-sm text-ink-3">
                After
                <span lang="ar" dir="rtl" className="text-arabic-sm text-ink-2">
                  {previous.arabic}
                </span>
                <span
                  className={cn(
                    showTransliteration
                      ? "font-serif text-base italic"
                      : "sr-only",
                  )}
                >
                  {previous.transliteration}
                </span>
              </p>
            )}
          </>
        )}
      </article>
      {step === 0 && !revealed && (
        <p className="mt-4 text-center text-xs leading-relaxed text-ink-3">
          {SCHEDULE_NOTE}
        </p>
      )}
    </SessionFrame>
  );
}

const MARKS = [
  { label: "Missed it", knewIt: false, dot: "bg-danger" },
  { label: "Knew it", knewIt: true, dot: "bg-primary" },
];

function MarkControls({ onMark }: { onMark: (knewIt: boolean) => void }) {
  return (
    <div className="animate-fade">
      <p id="recite-mark" className="mb-3 text-center text-sm text-ink-2">
        Did you say this Name?
      </p>
      <div
        role="group"
        aria-labelledby="recite-mark"
        className="grid grid-cols-2 gap-2"
      >
        {MARKS.map(({ label, knewIt, dot }, index) => (
          <button
            key={label}
            type="button"
            aria-keyshortcuts={String(index + 1)}
            onClick={() => onMark(knewIt)}
            className={cn(
              "relative flex h-[4.5rem] items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-base font-semibold text-ink shadow-card",
              "transition-[border-color,background-color,transform] duration-base ease-calm",
              "hover:border-line-strong hover:bg-surface-2 active:scale-[0.97]",
            )}
          >
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", dot)}
            />
            {label}
            <kbd
              aria-hidden="true"
              className="absolute top-1.5 right-2.5 hidden font-sans text-[0.6875rem] text-ink-3/70 [@media(hover:hover)]:block"
            >
              {index + 1}
            </kbd>
          </button>
        ))}
      </div>
    </div>
  );
}
