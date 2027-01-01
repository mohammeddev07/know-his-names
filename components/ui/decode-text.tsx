"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion";

interface DecodeTextProps {
  /** Latin interface text. Never pass a Name: Names are not scrambled. */
  text: string;
  /** Plays once per visit for this key, kept in sessionStorage. */
  once?: string;
}

const DECODE_MS = 480;
const FRAME_MS = 40;
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const NON_LATIN_LETTER = /(?!\p{Script=Latin})\p{L}/u;

function scramble(text: string, settled: number) {
  return Array.from(text, (char, index) => {
    if (index < settled || !/[a-z]/i.test(char)) return char;
    const letter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    return char === char.toUpperCase() ? letter.toUpperCase() : letter;
  }).join("");
}

function hasPlayed(key: string) {
  try {
    return sessionStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function markPlayed(key: string) {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage can be unavailable; it may then play again.
  }
}

/**
 * Letters settle into place from left to right. The real text is always in the
 * document, holding the layout and readable by assistive technology; the
 * moving letters are generated content drawn over it.
 */
export function DecodeText({ text, once }: DecodeTextProps) {
  const overlay = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = overlay.current;
    const key = once && `khn-decode:${once}`;
    if (!element || prefersReducedMotion() || NON_LATIN_LETTER.test(text))
      return;
    if (key && hasPlayed(key)) return;

    const length = Array.from(text).length;
    let start: number | null = null;
    let lastDraw = -Infinity;
    let frame = requestAnimationFrame(function draw(now) {
      if (start === null) {
        start = now;
        if (key) markPlayed(key);
      }
      const progress = (now - start) / DECODE_MS;
      if (progress >= 1) {
        element.removeAttribute("data-scramble");
        return;
      }
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now;
        element.setAttribute(
          "data-scramble",
          scramble(text, Math.floor(progress * length)),
        );
      }
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
      element.removeAttribute("data-scramble");
    };
  }, [text, once]);

  return (
    <span className="decode-text relative inline-block max-w-full">
      <span>{text}</span>
      <span ref={overlay} aria-hidden="true" />
    </span>
  );
}
