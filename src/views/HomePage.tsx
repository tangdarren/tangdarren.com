'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import Chronicle from '@/components/home/Chronicle';
import Grainient from '@/components/home/Grainient';

import styles from './HomePage.module.css';

type IntroPhase = 'loading' | 'revealing' | 'complete';

const LOCATION_TEXT = 'San Francisco';
/** When the cursor starts typing the location, after the name lands. */
const TYPE_START_MS = 1450;
const TYPE_CHAR_MS = 80;

/** Reads a CSS time variable in ms (production CSS may normalize 900ms to .9s). */
function cssDurationMs(element: Element, name: string, fallback: number) {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000) || fallback;
}

const FIRST_NAME = 'Darren';
const LAST_NAME = 'Tang';

function NameWord({
  text,
  lead,
  wordRef,
}: {
  text: string;
  lead?: string;
  wordRef: (node: HTMLSpanElement | null) => void;
}) {
  return (
    <span
      className={styles.word}
      ref={wordRef}
      style={lead ? { '--type-lead': lead } as CSSProperties : undefined}
    >
      <span className={styles.srOnly}>{text}</span>
      <span aria-hidden="true" className={styles.glyphs}>
        {[...text].map((char, index) => (
          <span key={`${char}-${index}`} className={styles.glyph} style={{ '--i': index } as CSSProperties}>
            <span className={styles.letter}>{char}</span>
          </span>
        ))}
      </span>
    </span>
  );
}

/** Name-first intro. The existing portfolio lives in PortfolioContent. */
export default function HomePage() {
  const [phase, setPhase] = useState<IntroPhase>('loading');
  const [typed, setTyped] = useState(0);
  const [atTop, setAtTop] = useState(true);
  const words = useRef<(HTMLSpanElement | null)[]>([null, null]);
  const startingRects = useRef<DOMRect[]>([]);

  useEffect(() => {
    let lastAtTop = window.scrollY <= 4;
    setAtTop(lastAtTop);
    const syncTop = () => {
      const next = window.scrollY <= 4;
      if (next !== lastAtTop) {
        lastAtTop = next;
        setAtTop(next);
      }
    };
    window.addEventListener('scroll', syncTop, { passive: true });
    return () => window.removeEventListener('scroll', syncTop);
  }, []);

  // Move the actual heading words from their loading positions into the hero.
  // Per-word transforms let the phone layout wrap without a text swap.
  useLayoutEffect(() => {
    if (phase !== 'revealing') return;

    const animations: Animation[] = [];
    words.current.forEach((word, index) => {
      const start = startingRects.current[index];
      if (!word || !start || typeof word.animate !== 'function') return;
      const end = word.getBoundingClientRect();
      if (!end.width || !end.height) return;
      const duration = cssDurationMs(word, '--hero-move-duration', 950);
      // One scale for both axes. A separate height scale stretches Tang,
      // because its line box and its letter width don't share a ratio.
      const scale = start.width / end.width;
      animations.push(word.animate([
        {
          transform: `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${scale})`,
        },
        { transform: 'none' },
      ], {
        duration,
        easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
        fill: 'both',
      }));
    });

    const onResize = () => setPhase('complete');
    window.addEventListener('resize', onResize);
    return () => {
      animations.forEach((animation) => animation.cancel());
      window.removeEventListener('resize', onResize);
    };
  }, [phase]);

  // The intro cursor types the location, then disappears when the reveal completes.
  useEffect(() => {
    if (phase !== 'revealing') return;
    let count = 0;
    let timer = setTimeout(function step() {
      count += 1;
      setTyped(count);
      if (count >= LOCATION_TEXT.length) setPhase('complete');
      else timer = setTimeout(step, TYPE_CHAR_MS);
    }, TYPE_START_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timers: ReturnType<typeof setTimeout>[] = [];
    let cancelled = false;
    let finished = false;
    let onLoad: (() => void) | undefined;

    const finish = () => {
      if (cancelled) return;
      finished = true;
      setPhase('complete');
    };
    const onMotionChange = () => {
      if (motion.matches) finish();
    };
    motion.addEventListener('change', onMotionChange);

    // CSS already shows the finished heading on the first reduced-motion frame.
    if (motion.matches) {
      queueMicrotask(finish);
    } else {
      const delay = (ms: number) => new Promise<void>((resolve) => {
        timers.push(setTimeout(resolve, ms));
      });
      const pageReady = new Promise<void>((resolve) => {
        if (document.readyState === 'complete') resolve();
        else {
          onLoad = resolve;
          window.addEventListener('load', onLoad, { once: true });
        }
      });
      const fontsReady = document.fonts?.ready.catch(() => undefined);
      // Keep the opening legible, wait for real readiness, and bound failures.
      const assetsReady = Promise.race([
        Promise.all([pageReady, fontsReady]),
        delay(6000),
      ]);
      // The name moves the moment it finishes typing. The CSS typing starts at
      // first paint, before this runs, so wait only for what's left.
      const word = words.current[0];
      const revealMs = word ? cssDurationMs(word, '--hero-reveal-duration', 600) : 600;
      const typedMs = Number(word?.parentElement?.getAnimations?.()[0]?.currentTime ?? 0);
      Promise.all([assetsReady, delay(Math.max(0, revealMs - typedMs))]).then(() => {
        if (cancelled || finished) return;
        if (motion.matches) {
          finish();
          return;
        }
        startingRects.current = words.current.map((word) =>
          word?.getBoundingClientRect() ?? new DOMRect(),
        );
        setPhase('revealing');
        // Also complete if animation events are disabled or interrupted, leaving
        // the typing plenty of room so this never cuts it off.
        timers.push(setTimeout(finish, TYPE_START_MS + LOCATION_TEXT.length * TYPE_CHAR_MS * 2));
      });
    }

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      if (onLoad) window.removeEventListener('load', onLoad);
      motion.removeEventListener('change', onMotionChange);
    };
  }, []);

  const shown = phase === 'complete' ? LOCATION_TEXT.length : typed;

  return (
    <>
    <section
      id="home"
      aria-labelledby="hero-name"
      data-phase={phase}
      className={styles.hero}
    >
      {phase !== 'complete' && (
        <span className={styles.loadingStatus} role="status" aria-label="Loading portfolio">Loading portfolio</span>
      )}
      {/* bleedTop must match .backdrop's negative top. */}
      <Grainient
        className={styles.backdrop}
        bleedTop={0.5}
        colors={['#faf5ea', '#9ae0be', '#fce8c5', '#f9b560', '#f37f40']}
        angle={52}
        bands={1.25}
        softness={0.92}
        flow={1.25}
        scale={1.0}
        speed={1.0}
        loopDuration={14}
        silk={0.34}
        grainAmount={0.065}
        grainSize={1.25}
        grainAnimated
        contrast={1.04}
        saturation={1.08}
        interactive
        stir={0.75}
      />
      <span className={styles.overscrollFix} aria-hidden="true" />
      <div className={styles.content}>
        <span className={styles.panel} aria-hidden="true" />
        <h1 id="hero-name" className={styles.name}>
          <span className={styles.nameText}>
            <NameWord text={FIRST_NAME} wordRef={(node) => { words.current[0] = node; }} />
            {' '}
            <NameWord
              text={LAST_NAME}
              lead={`calc(${FIRST_NAME.length} * var(--type-step) + var(--type-gap))`}
              wordRef={(node) => { words.current[1] = node; }}
            />
          </span>
        </h1>
        <div className={styles.details}>
          <p className={styles.role}>Software Engineer</p>
          <p className={styles.place}>
            <span className={styles.srOnly}>{LOCATION_TEXT}</span>
            <span aria-hidden="true">
              {LOCATION_TEXT.slice(0, shown)}
              <span className={styles.caret} />
              <span className={styles.untyped}>{LOCATION_TEXT.slice(shown)}</span>
            </span>
          </p>
        </div>
      </div>
      <figure className={styles.portrait}>
        <img
          src="/hero/darren-colonnade.jpg"
          alt="Darren Tang standing in a stone colonnade"
          width={1330}
          height={1400}
          fetchPriority="high"
          decoding="async"
        />
      </figure>
      <a
        href="#experience"
        className={styles.scrollHint}
        data-hidden={!atTop || undefined}
        aria-hidden={!atTop || undefined}
        tabIndex={atTop ? undefined : -1}
        aria-label="Scroll to education and work"
      >
        <span>More</span>
        <svg viewBox="0 0 16 24" width="11" height="16" aria-hidden="true">
          <path d="M8 2v19M2 15l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </section>
    <Chronicle />
    </>
  );
}
