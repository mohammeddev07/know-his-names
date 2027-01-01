import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Card, Page, PageHeader } from "@/components/ui/page";
import {
  CONTENT_VERSION,
  ENUMERATION_SOURCE,
  NAMES,
  SOURCES,
} from "@/lib/content/names";
import { REPOSITORY_URL, SYNC_ENABLED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Sources & methodology",
  description:
    "Which list of the 99 Names Know His Names follows, how translations are chosen, the sources used, and how content is reviewed.",
};

function Block({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-8">
      <h2 className="font-serif text-2xl text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink-2">
        {children}
      </div>
    </section>
  );
}

export default function SourcesPage() {
  const tally = { pending: 0, reviewed: 0, verified: 0 };
  for (const name of NAMES) tally[name.verificationStatus] += 1;
  const allVerified = tally.verified === NAMES.length;
  const anyPending = tally.pending > 0;

  return (
    <Page>
      <PageHeader
        title="Sources & methodology"
        description="Everything the app teaches about the Names comes from reviewed content files, never from its code. Here is where that content comes from and how it is checked."
      />

      <Card className="mb-10 p-5 sm:p-6">
        <p className="font-medium text-ink">
          Content version {CONTENT_VERSION}
          {allVerified ? ", verified" : ", under review"}
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
          {(["pending", "reviewed", "verified"] as const).map((status) => (
            <div key={status} className="rounded-2xl bg-surface-2 px-2 py-3">
              <dt className="text-xs text-ink-2 capitalize">{status}</dt>
              <dd className="mt-1 font-serif text-2xl text-ink tabular-nums">
                {tally[status]}
              </dd>
            </div>
          ))}
        </dl>
        {!allVerified && (
          <p className="mt-4 text-sm leading-relaxed text-ink-2">
            {anyPending
              ? "The Arabic, transliterations and English meanings are awaiting scholarly review. Explanations and pronunciation audio will only be added once they have been reviewed."
              : "Every entry has been through one review pass; pronunciation audio is still pending. A second, independent review is needed before content counts as verified."}
          </p>
        )}
      </Card>

      <div className="space-y-10">
        <Block id="list" title="The list this app follows">
          <p>
            Authentic hadith in Ṣaḥīḥ al-Bukhārī and Ṣaḥīḥ Muslim teach that
            Allah has ninety-nine Names and promise Paradise to whoever takes
            account of them (aḥṣāhā). Those hadith establish the number and the
            promise, but do not list the Names themselves.
          </p>
          <p>
            The familiar numbered list comes through a separate, more debated
            transmission ({ENUMERATION_SOURCE.title} and related routes). Hadith
            scholars have long discussed whether every Name in it, and its exact
            wording, goes back to the Prophet ﷺ himself or was compiled by a
            later narrator, and different narrations and editions of that
            transmission disagree with each other on as many as 23 Names. Know
            His Names does not present its list as a verbatim transcription of
            any single narration. It follows a documented
            <strong> classical traditional recension</strong> — the order
            explained in al-Khaṭṭābī&apos;s classical commentary{" "}
            <em>Shaʾn al-Duʿāʾ</em>, which does not count &ldquo;Allah&rdquo;
            itself among the ninety-nine and includes Al-Aḥad at No. 67 (a Name
            that is independently and firmly established in the Qur&apos;an and
            authentic hadith; only its place in this count is a matter of which
            edition is followed).
          </p>
          <p>
            This is a common, well-established choice, not a novel one — but it
            means a handful of entries rest on that debated transmission rather
            than on a Qur&apos;anic verse or another authentic hadith. Each
            entry records its own evidence and any open question; see{" "}
            <code className="text-[0.85em]">docs/content-review.md</code> in the
            project repository for the full audit, or use the{" "}
            <a
              href="#corrections"
              className="font-medium text-primary-soft-ink underline underline-offset-4"
            >
              Corrections
            </a>{" "}
            section below if you have a source-based suggestion.
          </p>
        </Block>

        <Block title="Transliteration">
          <p>
            Transliterations follow one consistent scheme. A line over a vowel
            (ā, ī, ū) marks a long vowel, a dot under a letter (ḥ, ṣ, ḍ, ṭ, ẓ)
            marks an emphatic sound, ʿ marks the letter ʿayn and ʾ marks a
            glottal stop. The definite article is written as it is pronounced,
            as in Ar-Raḥmān.
          </p>
        </Block>

        <Block title="Meanings">
          <p>
            Each Name has one short English rendering, chosen so it is easy to
            recall. No single English phrase can hold the full meaning of a
            Name, so treat each one as a doorway to further study rather than a
            complete definition.
          </p>
          <p>
            Some Names have no independent Qur&apos;anic or authentic-hadith
            attestation for their exact standalone wording — only for the
            traditional enumeration, or for a related verb, construct form or
            attribute. Those entries carry an evidence note on their Name page
            saying so plainly, rather than presenting every entry as equally
            certain.
          </p>
        </Block>

        <Block title="Paired Names">
          <p>
            Classical commentators, especially Ibn al-Qayyim, teach that several
            Names should not be presented in isolation because their praise lies
            in the pair: Aḍ-Ḍārr with An-Nāfiʿ, Al-Muʿizz with Al-Mudhill, and
            Al-Muntaqim with Al-ʿAfuww. Know His Names keeps each Name as its
            own numbered card — FSRS schedules and reviews them independently —
            but shows the paired Name and a short contextual note wherever the
            Name itself appears, so neither is ever read alone.
          </p>
          <p>
            Al-Māniʿ&apos;s classical counterpart, Al-Muʿṭī (the Giver), is not
            part of this ninety-nine-Name enumeration. It appears only as an
            explanatory companion next to Al-Māniʿ and is not a numbered card of
            its own. A few other complementary pairs (Al-Qābiḍ and Al-Bāsiṭ,
            Al-Khāfiḍ and Ar-Rāfiʿ, Al-Mubdiʾ and Al-Muʿīd, Al-Muḥyī and
            Al-Mumīt, Al-Muqaddim and Al-Muʾakhkhir) are linked the same way for
            teaching, without the stronger &ldquo;never alone&rdquo;
            requirement.
          </p>
        </Block>

        <Block title="Sources">
          <ul className="space-y-3">
            {SOURCES.map((source) => (
              <li
                key={source.id}
                className="rounded-2xl border border-line bg-surface p-4"
              >
                <p className="font-medium text-ink">{source.title}</p>
                <p className="mt-1 text-sm">{source.citation}</p>
                <p className="mt-1 text-sm">
                  <span className="text-ink">Used for:</span> {source.usedFor}
                </p>
                {source.url && (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary-soft-ink underline-offset-4 hover:underline"
                  >
                    View source
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Block>

        <Block title="How content is reviewed">
          <p>
            Before public launch, every entry is checked for Arabic spelling,
            ordering, transliteration, translation, explanation, sources,
            pronunciation and attribution. Each Name records its own status:
            pending, reviewed or verified. Reviewed content is released with a
            new content version, and verified content is never changed without
            another review.
          </p>
        </Block>

        <Block id="corrections" title="Corrections / scholarly feedback">
          <p>
            Scholars, Arabic specialists, students of knowledge and any learner
            who spots a possible error are warmly invited to write in. Please
            include the Name and a source or reference we can check — this
            channel is for evidence-based corrections, not general theological
            discussion.
          </p>
          <p>
            <a
              href="mailto:cntc.mak@gmail.com?subject=Know%20His%20Names%20%E2%80%94%20content%20correction"
              className="font-medium text-primary-soft-ink underline underline-offset-4"
            >
              cntc.mak@gmail.com
            </a>
            {REPOSITORY_URL && (
              <>
                {" "}
                — or open an issue on the{" "}
                <a
                  href={REPOSITORY_URL}
                  className="font-medium text-primary-soft-ink underline underline-offset-4"
                >
                  project&apos;s public repository
                </a>
                .
              </>
            )}
          </p>
          <p>Every report is reviewed before any content changes.</p>
        </Block>

        <Block id="privacy" title="Privacy">
          <p>
            Know His Names has no accounts, no advertising and no tracking.{" "}
            {SYNC_ENABLED
              ? "Your progress stays in this browser on this device unless you turn on sync."
              : "Your progress is stored only in this browser on this device and is never sent to a server."}{" "}
            Backup files you export stay wherever you save them.
          </p>
          {SYNC_ENABLED && (
            <>
              <p>
                If you turn on sync, an encrypted copy of your progress is kept
                at Cloudflare, which hosts this app. It is encrypted on your
                device with your private code, and the code is never sent, so
                the service can&apos;t read it. You can delete the copy from
                Settings at any time. A copy that goes unused for 12 months is
                removed the next time someone turns on sync.
              </p>
              <p>
                To limit how many new codes one network can create, a scrambled
                form (a keyed hash) of your IP address is kept when you create
                one. It is used only for that day&apos;s limit and is removed
                the next time anyone syncs on a later day. As with any website,
                Cloudflare can see ordinary connection data, such as your IP
                address and when you connect.
              </p>
            </>
          )}
          <p>
            Clearing this site&apos;s data or losing the device removes the
            progress stored on it
            {SYNC_ENABLED && ", along with your sync code"}. Export a backup
            from Settings to keep a copy.
          </p>
        </Block>
      </div>
    </Page>
  );
}
