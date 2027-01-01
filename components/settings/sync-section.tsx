"use client";

import { RefreshCw } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Card, Section } from "@/components/ui/page";
import { ProgressButton } from "@/components/ui/progress-button";
import { useProgress } from "@/hooks/use-progress";
import { useSync } from "@/hooks/use-sync";
import { cn } from "@/lib/cn";
import type { SyncSettings } from "@/lib/storage/progress-repository";
import { createSyncCode, parseSyncCode, SyncCodeError } from "@/lib/sync/code";
import { SyncCode } from "./sync-code";
import { problemText } from "./sync-copy";

type Message = { tone: "success" | "error"; text: string };
type Panel = { kind: "new"; code: string } | { kind: "join" };

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const SAVE_FAILED: Message = {
  tone: "error",
  text: "This browser couldn't save that change. Please try again.",
};

/** Optional encrypted sync. Not rendered in builds without the service. */
export function SyncSection() {
  const sync = useSync();
  const { status } = useProgress();
  const { settings } = sync;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const view = settings?.enabled
    ? "on"
    : (panel?.kind ?? (settings ? "paused" : "off"));

  // Each step replaces the controls of the last, so focus moves to the new
  // step's heading when the learner caused the change.
  const body = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    body.current?.querySelector<HTMLElement>("h3")?.focus();
  }, [view]);

  if (!sync.available) return null;

  const ready = status === "ready" && settings !== undefined;

  function open(next: Panel | null) {
    moveFocus.current = true;
    setMessage(null);
    setPanel(next);
  }
  const startNew = () => open({ kind: "new", code: createSyncCode() });
  const startJoin = () => open({ kind: "join" });

  /** Runs a change that ends in a new view, and explains a storage failure. */
  async function change(work: () => Promise<unknown>) {
    moveFocus.current = true;
    setMessage(null);
    try {
      await work();
      setPanel(null);
    } catch {
      moveFocus.current = false;
      setMessage(SAVE_FAILED);
    }
  }

  async function deleteData() {
    setDeleting(true);
    setMessage(null);
    moveFocus.current = true;
    const outcome = await sync.deleteRemote();
    setDeleting(false);
    setConfirmingDelete(false);
    if (outcome.status === "deleted") {
      setMessage({
        tone: "success",
        text: "Synced data deleted. Your progress on this device hasn't changed.",
      });
    } else {
      moveFocus.current = false;
      setMessage({
        tone: "error",
        text: `The synced data wasn't deleted. ${problemText(outcome.problem)}`,
      });
    }
  }

  const askToDelete = () => {
    setMessage(null);
    setConfirmingDelete(true);
  };

  return (
    <Section title="Sync">
      <Card className="p-5 sm:p-6">
        <div ref={body}>
          {!sync.supported && settings !== undefined ? (
            <p className="text-[0.9375rem] leading-relaxed text-ink-2">
              {problemText({ kind: "unsupported" })} Your progress still saves
              on this device.
            </p>
          ) : view === "on" && settings ? (
            <SyncOn
              settings={settings}
              onTurnOff={() => change(sync.turnOff)}
              onDelete={askToDelete}
            />
          ) : panel?.kind === "new" ? (
            <NewCode
              code={panel.code}
              replacing={Boolean(settings) && settings?.offReason !== "deleted"}
              onConfirm={() => change(() => sync.turnOn(panel.code))}
              onCancel={() => open(null)}
            />
          ) : panel?.kind === "join" ? (
            <JoinCode
              onJoining={() => {
                moveFocus.current = true;
                setMessage(null);
              }}
              onJoined={() => {
                setPanel(null);
                setMessage({
                  tone: "success",
                  text: "This device now syncs with that code.",
                });
              }}
              onCancel={() => open(null)}
            />
          ) : settings ? (
            <SyncPaused
              settings={settings}
              onResume={() => change(sync.resume)}
              onNew={startNew}
              onJoin={startJoin}
              onDelete={askToDelete}
            />
          ) : (
            <>
              <StepTitle>Keep your progress on more than one device</StepTitle>
              <Text>
                Sync is optional and needs no account. Your progress is
                encrypted on this device with a private code, so the service
                can&apos;t read it.
              </Text>
              <Actions>
                <Button onClick={startNew} disabled={!ready}>
                  Turn on
                </Button>
                <Button
                  variant="secondary"
                  onClick={startJoin}
                  disabled={!ready}
                >
                  Use a code
                </Button>
              </Actions>
            </>
          )}
        </div>
        <p
          role={message?.tone === "error" ? "alert" : "status"}
          className={cn(
            "text-sm empty:hidden",
            message && "mt-4 rounded-2xl px-4 py-3",
            message?.tone === "error" && "bg-danger-soft text-danger",
            message?.tone === "success" &&
              "bg-primary-soft text-primary-soft-ink",
          )}
        >
          {message?.text}
        </p>
      </Card>

      <Dialog
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title="Delete synced data?"
        actions={
          <>
            <Button
              variant="quiet"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              className="text-danger!"
              onClick={deleteData}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete synced data"}
            </Button>
          </>
        }
      >
        <p>
          This deletes the encrypted copy for every device that uses this code.
          Each device turns sync off the next time it syncs, and keeps the
          progress it already has.
        </p>
        <p className="mt-3">This can&apos;t be undone.</p>
      </Dialog>
    </Section>
  );
}

function StepTitle({ children }: { children: ReactNode }) {
  return (
    <h3 tabIndex={-1} className="font-medium text-ink outline-none">
      {children}
    </h3>
  );
}

function Text({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">
      {children}
    </p>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap gap-3">{children}</div>;
}

function NewCode({
  code,
  replacing,
  onConfirm,
  onCancel,
}: {
  code: string;
  replacing: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <StepTitle>Save your sync code</StepTitle>
      <Text>
        Keep this code somewhere safe, such as a password manager. Anyone who
        has it can read and change your synced progress, and a lost code
        can&apos;t be recovered. You can view it here later.
      </Text>
      <div className="mt-4">
        <SyncCode code={code} />
      </div>
      {replacing && (
        <Text>
          This replaces the code stored on this device. To delete the data
          synced with the old code, go back and do that first.
        </Text>
      )}
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-[0.9375rem] text-ink">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
          className="size-5 shrink-0 accent-primary"
        />
        I&apos;ve saved this code
      </label>
      <Actions>
        <Button
          disabled={!saved || busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
        >
          Turn on sync
        </Button>
        <Button variant="quiet" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </Actions>
    </>
  );
}

function JoinCode({
  onJoining,
  onJoined,
  onCancel,
}: {
  onJoining: () => void;
  onJoined: () => void;
  onCancel: () => void;
}) {
  const { join } = useSync();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setError(null);
    let problem: string;
    try {
      const { code } = parseSyncCode(text);
      setBusy(true);
      onJoining();
      const outcome = await join(code);
      if (outcome.status === "joined") {
        onJoined();
        return;
      }
      problem =
        outcome.status === "not-found"
          ? "Nothing was found for this code. Check it on your other device, and make sure that device has synced."
          : outcome.status === "deleted"
            ? "The data synced with this code was deleted. Create a new code on one of your devices instead."
            : problemText(outcome.problem);
    } catch (cause) {
      problem =
        cause instanceof SyncCodeError ? cause.message : SAVE_FAILED.text;
    }
    setBusy(false);
    setError(problem);
    input.current?.focus();
  }

  return (
    <form onSubmit={submit} noValidate>
      <StepTitle>Use a code from another device</StepTitle>
      <Text>
        On your other device, open Settings and choose View code. The progress
        on both devices is combined, and nothing is lost.
      </Text>
      <label htmlFor={id} className="mt-4 block text-sm text-ink-2">
        Sync code
      </label>
      <input
        ref={input}
        id={id}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        readOnly={busy}
        aria-invalid={error !== null}
        aria-describedby={`${id}-error`}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className="mt-2 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 font-mono text-base text-ink aria-invalid:border-danger"
      />
      <p
        id={`${id}-error`}
        role="alert"
        className="mt-2 text-sm text-danger empty:hidden"
      >
        {error}
      </p>
      <Actions>
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Sync this device"}
        </Button>
        <Button variant="quiet" onClick={onCancel} disabled={busy}>
          Go back
        </Button>
      </Actions>
    </form>
  );
}

function SyncOn({
  settings,
  onTurnOff,
  onDelete,
}: {
  settings: SyncSettings;
  onTurnOff: () => void;
  onDelete: () => void;
}) {
  const { syncNow, running, problem } = useSync();
  const [showCode, setShowCode] = useState(false);
  const codeId = useId();
  return (
    <>
      <StepTitle>Sync is on</StepTitle>
      <p className="mt-1 text-sm text-ink-2">
        {running
          ? "Syncing…"
          : settings.lastSyncedAt
            ? `Last synced ${dateTime.format(new Date(settings.lastSyncedAt))}`
            : "Not synced yet"}
      </p>
      <p role="status" className="mt-1 text-sm text-ink-2 empty:hidden">
        {!running && problem && problemText(problem)}
      </p>
      <Actions>
        <ProgressButton
          variant="secondary"
          doneLabel="Synced"
          onRun={async () => {
            const outcome = await syncNow();
            if (outcome.status !== "synced") throw new Error("Not synced");
          }}
          // The reason is already shown above.
          onError={() => {}}
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          Sync now
        </ProgressButton>
        <Button
          variant="ghost"
          aria-expanded={showCode}
          aria-controls={codeId}
          onClick={() => setShowCode(!showCode)}
        >
          {showCode ? "Hide code" : "View code"}
        </Button>
      </Actions>
      <div id={codeId} className="mt-4 empty:hidden">
        {showCode && <SyncCode code={settings.code} />}
      </div>
      <div className="mt-5 flex flex-wrap gap-x-2 gap-y-1 border-t border-line pt-4">
        <Button variant="quiet" size="sm" onClick={onTurnOff}>
          Turn off on this device
        </Button>
        <DeleteButton onClick={onDelete} />
      </div>
    </>
  );
}

const OFF_COPY = {
  manual: {
    title: "Sync is off on this device",
    text: "Your progress still saves here. Resume to combine it with your other devices again.",
  },
  import: {
    title: "Sync was turned off by your import",
    text: "The old code would merge your earlier progress back into what you imported. To keep only the imported progress, use a new code.",
  },
  deleted: {
    title: "The synced data was deleted",
    text: "Sync is off on this device, and your progress here hasn't changed. To sync again, use a new code, or one you created on another device.",
  },
} as const;

/** Sync is off, but this device still has its code. */
function SyncPaused({
  settings,
  onResume,
  onNew,
  onJoin,
  onDelete,
}: {
  settings: SyncSettings;
  onResume: () => void;
  onNew: () => void;
  onJoin: () => void;
  onDelete: () => void;
}) {
  const reason = settings.offReason ?? "manual";
  const { title, text } = OFF_COPY[reason];
  return (
    <>
      <StepTitle>{title}</StepTitle>
      <Text>{text}</Text>
      <Actions>
        {reason === "manual" && <Button onClick={onResume}>Resume</Button>}
        <Button
          variant={reason === "manual" ? "secondary" : "primary"}
          onClick={onNew}
        >
          Use a new code
        </Button>
        <Button
          variant={reason === "manual" ? "quiet" : "secondary"}
          onClick={onJoin}
        >
          Use a code
        </Button>
      </Actions>
      {reason !== "deleted" && (
        <div className="mt-5 flex flex-wrap gap-x-2 gap-y-1 border-t border-line pt-4">
          {reason === "import" && (
            <Button variant="quiet" size="sm" onClick={onResume}>
              Resume with the old code
            </Button>
          )}
          <DeleteButton onClick={onDelete} />
        </div>
      )}
    </>
  );
}

function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="quiet"
      size="sm"
      className="text-danger!"
      onClick={onClick}
    >
      Delete synced data
    </Button>
  );
}
