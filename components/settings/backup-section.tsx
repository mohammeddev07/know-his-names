"use client";

import { Download, Undo2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Card, Section } from "@/components/ui/page";
import { ProgressButton } from "@/components/ui/progress-button";
import { useProgress } from "@/hooks/use-progress";
import { useSync } from "@/hooks/use-sync";
import { cn } from "@/lib/cn";
import {
  BackupError,
  backupFileName,
  exportBackup,
  MAX_BACKUP_BYTES,
  parseBackup,
  type ParsedBackup,
} from "@/lib/storage/backup";

type Message = { tone: "success" | "error"; text: string };

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "long",
  timeStyle: "short",
});

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function download(text: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Export, import (with confirmation) and undo of a local progress backup. */
export function BackupSection() {
  const progress = useProgress();
  const { status, getRollbackSavedAt } = progress;
  const sync = useSync();
  const syncOn = sync.available && Boolean(sync.settings?.enabled);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [rollbackAt, setRollbackAt] = useState<string | null>(null);
  const ready = status === "ready";

  useEffect(() => {
    if (!ready) return;
    let active = true;
    getRollbackSavedAt()
      .then((savedAt) => active && setRollbackAt(savedAt))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ready, getRollbackSavedAt]);

  async function exportProgress() {
    setMessage(null);
    const now = new Date();
    const filename = backupFileName(now);
    const snapshot = await progress.exportSnapshot();
    const { text, omittedReviews } = exportBackup(snapshot, now);
    download(text, filename);
    setMessage({
      tone: "success",
      text: `Backup saved as ${filename}.${
        omittedReviews > 0
          ? ` Your history is too long for one file, so the oldest ${count(omittedReviews, "review")} ${omittedReviews === 1 ? "was" : "were"} left out. Your progress and schedule are complete.`
          : ""
      }`,
    });
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setMessage({
        tone: "error",
        text: "This file is too large to be a Know His Names backup.",
      });
      return;
    }
    try {
      setPending(parseBackup(await file.text()));
    } catch (error) {
      setMessage({
        tone: "error",
        text:
          error instanceof BackupError
            ? error.message
            : "This file couldn't be read. Please choose another file.",
      });
    }
  }

  async function confirmImport() {
    if (!pending) return;
    setBusy(true);
    try {
      await progress.replaceProgress(pending.snapshot);
      // Replacing progress also turned sync off, in the same save.
      await sync.refresh();
      setRollbackAt(await getRollbackSavedAt());
      setMessage({
        tone: "success",
        text: `Progress imported. Your previous progress was kept, so you can switch back.${syncOn ? " Sync is off on this device." : ""}`,
      });
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  async function restorePrevious() {
    setBusy(true);
    setMessage(null);
    try {
      await progress.restoreRollback();
      // This turned sync off too.
      await sync.refresh();
      setRollbackAt(await getRollbackSavedAt());
      setMessage({
        tone: "success",
        text: `Your previous progress is back.${syncOn ? " Sync is off on this device." : ""}`,
      });
    } finally {
      setRestoring(false);
      setBusy(false);
    }
  }

  const currentIntroduced = progress.cards.size;

  return (
    <Section title="Backup">
      <Card className="p-5 sm:p-6">
        <p className="text-[0.9375rem] leading-relaxed text-ink-2">
          {syncOn
            ? "Sync keeps an encrypted copy of your progress, but a backup is a file you control."
            : "Your progress is saved only in this browser on this device."}{" "}
          Export a backup from time to time, and use it to restore your progress
          here or on another device.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <ProgressButton
            variant="secondary"
            doneLabel="Exported"
            onRun={exportProgress}
            onError={() =>
              setMessage({
                tone: "error",
                text: "The backup couldn't be created. Please try again.",
              })
            }
            disabled={!ready || busy}
          >
            <Download aria-hidden="true" className="size-4" />
            Export progress
          </ProgressButton>
          <Button
            variant="secondary"
            onClick={() => fileInput.current?.click()}
            disabled={!ready || busy}
          >
            <Upload aria-hidden="true" className="size-4" />
            Import progress
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            onChange={chooseFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        {rollbackAt && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
            <p className="text-sm text-ink-2">
              The progress you replaced on{" "}
              {dateTime.format(new Date(rollbackAt))} is still kept.
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRestoring(true)}
              disabled={busy}
            >
              <Undo2 aria-hidden="true" className="size-4" />
              Switch back
            </Button>
          </div>
        )}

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
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Replace your progress?"
        actions={
          <>
            <Button
              variant="quiet"
              onClick={() => setPending(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <ProgressButton
              doneLabel="Imported"
              onRun={confirmImport}
              onError={() =>
                setMessage({
                  tone: "error",
                  text: "The import didn't complete, so nothing was changed. Please try again.",
                })
              }
            >
              Replace progress
            </ProgressButton>
          </>
        }
      >
        {pending && (
          <>
            <p>
              This backup is from{" "}
              {dateTime.format(new Date(pending.summary.exportedAt))}. It has{" "}
              {count(pending.summary.namesIntroduced, "Name")} introduced and{" "}
              {count(pending.summary.reviews, "review")}.
            </p>
            <p className="mt-3">
              Importing replaces the progress on this device (
              {count(currentIntroduced, "Name")} introduced). Your current
              progress is kept, so you can switch back afterwards.
            </p>
            {syncOn && (
              <p className="mt-3">
                Sync will be turned off on this device, because it would merge
                the replaced progress back in.
              </p>
            )}
            {pending.summary.unknownNames > 0 && (
              <p className="mt-3">
                It also includes {count(pending.summary.unknownNames, "Name")}{" "}
                this version of the app doesn&apos;t have. They will be kept but
                not shown.
              </p>
            )}
          </>
        )}
      </Dialog>

      <Dialog
        open={restoring}
        onClose={() => setRestoring(false)}
        title="Switch back to your previous progress?"
        actions={
          <>
            <Button
              variant="quiet"
              onClick={() => setRestoring(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <ProgressButton
              doneLabel="Switched"
              onRun={restorePrevious}
              onError={() =>
                setMessage({
                  tone: "error",
                  text: "Your previous progress couldn't be restored. Please try again.",
                })
              }
            >
              Switch back
            </ProgressButton>
          </>
        }
      >
        <p>
          It replaces the progress on this device, including anything you
          learned since. What you have now is kept in its place, so you can
          change your mind.
        </p>
        {syncOn && (
          <p className="mt-3">
            Sync will be turned off on this device, because it would mix the two
            together.
          </p>
        )}
      </Dialog>
    </Section>
  );
}
