"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Card, Page, PageHeader, Section } from "@/components/ui/page";
import { REVIEW_MODE_OPTIONS } from "@/components/learning/mode-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { useProgress } from "@/hooks/use-progress";
import { CONTENT_VERSION } from "@/lib/content/names";
import {
  NEW_NAMES_PER_DAY_OPTIONS,
  type NameAnswerStyle,
  type UserPreferences,
} from "@/lib/learning/types";
import { APP_VERSION, SYNC_ENABLED } from "@/lib/site";
import { applyThemeWithInk, type ThemePreference } from "@/lib/theme";
import { BackupSection } from "./backup-section";
import { SyncSection } from "./sync-section";

const ANSWER_OPTIONS: { value: NameAnswerStyle; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "choice", label: "Choose" },
  { value: "reveal", label: "Reveal" },
];

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsView() {
  const { preferences, updatePreferences, status } = useProgress();
  const [saveError, setSaveError] = useState<string | null>(null);
  const themeControl = useRef<HTMLDivElement>(null);
  const disabled = status !== "ready";

  const save = (patch: Partial<UserPreferences>) => {
    setSaveError(null);
    updatePreferences(patch).catch(() =>
      setSaveError("That change wasn't saved. Please try again."),
    );
  };

  const changeTheme = (theme: ThemePreference) => {
    // The new theme spreads from the option that was chosen.
    const chosen = themeControl.current?.querySelector(
      `input[value="${theme}"]`,
    )?.parentElement;
    applyThemeWithInk(theme, chosen ?? { x: 0, y: 0 });
    save({ theme });
  };

  return (
    <Page>
      <PageHeader title="Settings" />

      {status === "unavailable" && (
        <p className="mb-6 rounded-2xl bg-gold-soft px-4 py-3 text-sm text-gold-ink">
          This browser isn&apos;t allowing the app to store data, so learning
          settings and backups are unavailable. The theme can still be changed.
        </p>
      )}
      <p
        role="alert"
        className="mb-6 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger empty:hidden"
      >
        {saveError}
      </p>

      <Section title="Learning" className="mt-0">
        <Card className="space-y-7 p-5 sm:p-6">
          <div>
            <SegmentedControl
              legend="New Names per day"
              options={NEW_NAMES_PER_DAY_OPTIONS.map((n) => ({
                value: n,
                label: String(n),
              }))}
              value={preferences.newNamesPerDay}
              onChange={(newNamesPerDay) => save({ newNamesPerDay })}
              disabled={disabled}
            />
            <p className="mt-2 text-sm text-ink-2">
              Small daily steps help each Name settle. Three a day is a good
              start.
            </p>
          </div>
          <div>
            <SegmentedControl
              legend="Review mode"
              options={REVIEW_MODE_OPTIONS}
              value={preferences.reviewMode}
              onChange={(reviewMode) => save({ reviewMode })}
              disabled={disabled}
            />
            <p className="mt-2 text-sm text-ink-2">
              The Names come first here, and their meanings second. Name: see
              the meaning, recall the Name. Meaning: see the Name, recall what
              it means. Mixed: both, with Names first.
            </p>
          </div>
          <div>
            <SegmentedControl
              legend="Answers in Name practice"
              options={ANSWER_OPTIONS}
              value={preferences.nameAnswerStyle}
              onChange={(nameAnswerStyle) => save({ nameAnswerStyle })}
              disabled={disabled}
            />
            <p className="mt-2 text-sm text-ink-2">
              Automatic: choose from a few Names while one is new, then recall
              it unaided. Choose: always pick from a few. Reveal: always recall
              it yourself, then say how well you remembered.
            </p>
          </div>
          <Switch
            label="Show transliteration in reviews"
            description="Turn this off to practise reading the Arabic on its own."
            checked={preferences.showTransliteration}
            onChange={(showTransliteration) => save({ showTransliteration })}
            disabled={disabled}
          />
        </Card>
      </Section>

      <Section title="Appearance">
        <Card className="p-5 sm:p-6">
          <div ref={themeControl}>
            <SegmentedControl
              legend="Theme"
              options={THEME_OPTIONS}
              value={preferences.theme}
              onChange={changeTheme}
              disabled={status === "loading"}
            />
          </div>
        </Card>
      </Section>

      <SyncSection />
      <BackupSection />

      <Section title="About">
        <Card as="section" className="divide-y divide-line overflow-hidden">
          <Link
            href="/sources"
            className="flex min-h-14 items-center justify-between gap-4 px-5 py-3 text-ink transition-colors duration-200 hover:bg-surface-2 sm:px-6"
          >
            <span>
              <span className="block font-medium">
                Sources &amp; methodology
              </span>
              <span className="block text-sm text-ink-2">
                Where the content comes from and how it is reviewed
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-ink-3"
            />
          </Link>
          <Link
            href="/sources#privacy"
            className="flex min-h-14 items-center justify-between gap-4 px-5 py-3 text-ink transition-colors duration-200 hover:bg-surface-2 sm:px-6"
          >
            <span>
              <span className="block font-medium">Privacy</span>
              <span className="block text-sm text-ink-2">
                No accounts, no tracking. Progress stays on this device
                {SYNC_ENABLED && " unless you turn on sync"}.
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-ink-3"
            />
          </Link>
          <Link
            href="/sources#corrections"
            className="flex min-h-14 items-center justify-between gap-4 px-5 py-3 text-ink transition-colors duration-200 hover:bg-surface-2 sm:px-6"
          >
            <span>
              <span className="block font-medium">
                Corrections &amp; scholarly feedback
              </span>
              <span className="block text-sm text-ink-2">
                Spotted a mistake? Tell us, with a source.
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-ink-3"
            />
          </Link>
          <p className="px-5 py-4 text-sm text-ink-3 sm:px-6">
            Version {APP_VERSION}, content {CONTENT_VERSION}
          </p>
        </Card>
      </Section>
    </Page>
  );
}
