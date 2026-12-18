'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { EDUCATION, EXPERIENCE } from '@/data/experience';
import { HOMEPAGE_PROJECTS } from '@/data/homepage';
import { RESUME_PDF_PATH, SOCIAL_LINKS } from '@/data/socials';
import { SKILL_GROUPS, skillLabel } from '@/data/skills';

import PhotoGallery, { type PhotoGalleryHandle } from './PhotoGallery';
import styles from './Chronicle.module.css';

interface JourneyEntry {
  id: string;
  kind: 'Education' | 'Work';
  title: ReactNode;
  place: string;
  dates: string;
  sortKey: number;
  points?: string[];
  photo?: { src: string; alt: string; zoom?: number };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "June 2026 – Present" → 2026 * 12 + 5, for oldest-first ordering. */
function startOf(dates: string) {
  const match = /([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/.exec(dates);
  if (!match) return { year: 0, key: 0 };
  const year = Number(match[2]);
  return { year, key: year * 12 + Math.max(0, MONTHS.indexOf(match[1].toLowerCase())) };
}

const EXPERIENCE_ENTRIES: JourneyEntry[] = EXPERIENCE.map<JourneyEntry>((job) => {
  const start = startOf(job.dates ?? '');
  return {
    id: job.company,
    kind: 'Work',
    title: job.role,
    place: job.company,
    dates: job.dates ?? '',
    sortKey: start.key,
    points: job.bullets,
    photo: job.photo,
  };
}).sort((a, b) => a.sortKey - b.sortKey);

const EDUCATION_ENTRIES: JourneyEntry[] = EDUCATION.map<JourneyEntry>((school) => {
  const start = startOf(school.dates);
  return {
    id: school.school,
    kind: 'Education',
    title: school.school,
    place: school.degree,
    dates: school.dates,
    sortKey: start.key,
    photo: school.photo,
  };
}).sort((a, b) => a.sortKey - b.sortKey);

const JOURNEY_ENTRIES = [...EDUCATION_ENTRIES, ...EXPERIENCE_ENTRIES]
  .sort((a, b) => a.sortKey - b.sortKey);

function EntryPhoto({ entry }: { entry: JourneyEntry }) {
  if (entry.photo) {
    return (
      <div className={styles.stopMedia}>
        <img
          src={entry.photo.src}
          alt={entry.photo.alt}
          width={900}
          height={600}
          loading="lazy"
          decoding="async"
          style={entry.photo.zoom ? { transform: `scale(${entry.photo.zoom})` } : undefined}
        />
      </div>
    );
  }
  return (
    <div className={`${styles.stopMedia} ${styles.photoSlot}`} aria-hidden="true">
      <span>Photo · {entry.place}</span>
    </div>
  );
}

/**
 * Sticky horizontal rail. Vertical scroll drives the track sideways, then the
 * section releases and you continue down the page.
 */
function JourneyRail({
  id,
  indexLabel,
  title,
  entries,
  onOpenPhotos,
}: {
  id: string;
  indexLabel: string;
  title: string;
  entries: JourneyEntry[];
  onOpenPhotos: () => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLOListElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const moveMilestone = (direction: -1 | 1) => {
    const section = sectionRef.current;
    const pin = pinRef.current;
    const track = trackRef.current;
    if (!section || !pin || !track || getComputedStyle(pin).position !== 'sticky') return;
    const horizontal = track.scrollWidth - section.clientWidth;
    const travel = section.offsetHeight - pin.offsetHeight;
    if (horizontal <= 0 || travel <= 0) return;
    const start = window.scrollY + section.getBoundingClientRect().top;
    const step = (track.children[1] as HTMLElement | undefined)?.offsetWidth ?? section.clientWidth / 3;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const target = window.scrollY - start + direction * (step + gap) / horizontal * travel;
    window.scrollTo({ top: start + Math.max(0, Math.min(travel, target)), behavior: 'smooth' });
  };

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const pin = pinRef.current;
    const track = trackRef.current;
    if (!section || !pin || !track) return;
    let horizontal = 0;
    let travel = 0;
    let frame = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let previousProgress = -1;
    let previousHidden: boolean | null = null;
    let previousPrevDisabled: boolean | null = null;
    let previousNextDisabled: boolean | null = null;
    const progress = progressRef.current;
    const update = () => {
      frame = 0;
      const scrolled = -section.getBoundingClientRect().top;
      // Hide the progress bar once the rail releases and scrolls toward Skills;
      // bring it back as soon as you scroll back into the timeline.
      const hidden = travel > 0 && scrolled > travel + 24;
      if (hidden !== previousHidden) {
        previousHidden = hidden;
        if (hidden) section.dataset.progressHidden = 'true';
        else delete section.dataset.progressHidden;
      }
      const p = travel ? Math.min(1, Math.max(0, scrolled / travel)) : 0;
      // Rails outside their scroll range need no transform updates.
      if (p === previousProgress) return;
      previousProgress = p;
      track.style.transform = `translate3d(${-horizontal * p}px, 0, 0)`;
      if (progress) progress.style.transform = `scaleX(${p})`;
      const prevDisabled = p <= 0.001;
      if (prevDisabled !== previousPrevDisabled) {
        previousPrevDisabled = prevDisabled;
        if (previousRef.current) previousRef.current.disabled = prevDisabled;
      }
      const nextDisabled = p >= 0.999 || !travel;
      if (nextDisabled !== previousNextDisabled) {
        previousNextDisabled = nextDisabled;
        if (nextRef.current) nextRef.current.disabled = nextDisabled;
      }
    };
    const measure = () => {
      // Measure only when dimensions change; scrolling updates transforms only.
      const pinned = getComputedStyle(pin).position === 'sticky';
      horizontal = pinned ? Math.max(0, track.scrollWidth - section.clientWidth) : 0;
      travel = horizontal > 0
        ? Math.max(horizontal, window.innerHeight)
        : 0;
      const height = pinned ? `${pin.offsetHeight + travel}px` : 'auto';
      if (section.style.height !== height) section.style.height = height;
      previousProgress = -1;
      update();
    };
    let sectionVisible = true;
    const onScroll = () => {
      if (sectionVisible && !frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(pin);
    observer.observe(track);
    const visibilityObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => {
          sectionVisible = entry.isIntersecting;
          if (!frame) frame = requestAnimationFrame(update);
        }, { rootMargin: '200px 0px' })
      : null;
    visibilityObserver?.observe(section);
    section.dataset.railReady = 'true';
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    motion.addEventListener('change', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibilityObserver?.disconnect();
      delete section.dataset.railReady;
      delete section.dataset.progressHidden;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      motion.removeEventListener('change', measure);
    };
  }, [entries]);

  return (
    <section
      id={id}
      ref={sectionRef}
      aria-labelledby={`${id}-title`}
      className={styles.journey}
    >
      <div ref={pinRef} className={styles.journeyPin}>
        <header className={styles.journeyHeader}>
          <div className={styles.chapterRule} aria-hidden="true">
            <span className={styles.chapterIndex}>{indexLabel}</span>
            <span className={styles.chapterLine} />
          </div>
          <div className={styles.journeyHeadingRow}>
            <h2 id={`${id}-title`} className={styles.journeyTitle}>
              {title}
            </h2>
            <div className={styles.journeyActions}>
              <button type="button" className={styles.morePhotos} onClick={onOpenPhotos}>
                More photos
              </button>
              <div className={styles.journeyButtons}>
                <button ref={previousRef} type="button" aria-label="Previous milestone" onClick={() => moveMilestone(-1)}>
                  <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
                <button ref={nextRef} type="button" aria-label="Next milestone" onClick={() => moveMilestone(1)}>
                  <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </header>

        <div className={styles.journeyStage}>
          <ol
            ref={trackRef}
            className={styles.journeyTrack}
            aria-label={`${title} timeline`}
          >
            <li className={`${styles.stop} ${styles.journeyIntro}`} aria-label="Introduction">
              <figure className={styles.introPortrait}>
                <img src="/timeline/darren-portrait.jpg" alt="Darren Tang in a suit in front of a stone building" width={900} height={900} loading="lazy" decoding="async" />
                <figcaption>Darren Tang <span>A lifelong learner</span></figcaption>
              </figure>
            </li>
            {entries.map((entry, index) => (
              <li
                key={entry.id}
                data-cut={index % 3}
                data-kind={entry.kind}
                className={`${styles.stop}${index % 2 === 1 ? ` ${styles.stopBelow}` : ''}`}
              >
                <article className={styles.stopAbove}>
                  <div className={styles.stopCopy}>
                    <div className={styles.stopCard}>
                      <div className={styles.stopMeta}>
                        <p className={styles.stopDates}>{entry.dates}</p>
                        <p className={styles.srOnly}>{entry.kind}</p>
                      </div>
                      <h3 className={styles.stopTitle}>{entry.title}</h3>
                      <p className={styles.stopPlace}>{entry.place}</p>
                      {entry.points?.[0] && (
                        <p className={styles.stopPoint}>{entry.points[0]}</p>
                      )}
                    </div>
                  </div>
                  <EntryPhoto entry={entry} />
                </article>
                <span className={styles.stopStem} aria-hidden="true" />
                <span className={styles.stopDot} aria-hidden="true" />
              </li>
            ))}
          </ol>
        </div>
        <div className={styles.journeyProgress} aria-hidden="true"><span ref={progressRef} /></div>
      </div>
    </section>
  );
}

/**
 * Education and experience share one chronological rail, followed by projects
 * and contact.
 */
export default function Chronicle() {
  const rootRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<PhotoGalleryHandle>(null);
  const openPhotos = () => galleryRef.current?.open();

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        delete (entry.target as HTMLElement).dataset.pending;
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    const pending = Array.from(root.querySelectorAll<HTMLElement>('[data-rise]')).filter(
      (node) => node.getBoundingClientRect().top > window.innerHeight,
    );
    pending.forEach((node) => {
      node.dataset.pending = '';
      observer.observe(node);
    });
    return () => {
      observer.disconnect();
      pending.forEach((node) => delete node.dataset.pending);
    };
  }, []);

  return (
    <div ref={rootRef} className={styles.root}>
      <span id="education" aria-hidden="true" />
      <JourneyRail
        id="experience"
        indexLabel="01"
        title="My Journey"
        entries={JOURNEY_ENTRIES}
        onOpenPhotos={openPhotos}
      />
      <PhotoGallery ref={galleryRef} />

      <section id="skills" aria-labelledby="skills-title" className={styles.skills}>
        <div className={styles.sectionHead} data-rise>
          <div className={styles.chapterRule} aria-hidden="true">
            <span className={styles.chapterIndex}>02</span>
            <span className={styles.chapterLine} />
          </div>
          <h2 id="skills-title" className={styles.heading}>Toolkit</h2>
        </div>
        <div className={styles.skillGroups}>
          {SKILL_GROUPS.map((group) => (
            <div key={group.label} className={styles.skillRow} data-rise>
              <h3 className={styles.skillCategory}>{group.label}</h3>
              <ul className={styles.skillList} aria-label={group.label}>
                {group.items.map((skill) => {
                  const label = skillLabel(skill);
                  return (
                    <li key={label}>
                      {typeof skill === 'string' ? (
                        label
                      ) : (
                        <a href={skill.href} target="_blank" rel="noopener noreferrer">
                          {label}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section id="projects" aria-labelledby="projects-title" className={styles.projects}>
        <div className={styles.sectionHead} data-rise>
          <div className={styles.chapterRule} aria-hidden="true">
            <span className={styles.chapterIndex}>03</span>
            <span className={styles.chapterLine} />
          </div>
          <h2 id="projects-title" className={styles.heading}>Projects</h2>
        </div>
        <ul className={styles.projectList}>
          {HOMEPAGE_PROJECTS.map((project) => (
            <li key={project.id} data-rise>
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.project}
              >
                <h3 className={styles.projectName}>
                  {project.name}
                  <span className={styles.projectCaret} aria-hidden="true" />
                </h3>
                <p className={styles.projectText}>
                  {project.description}
                  <span className={styles.projectLabel}>{project.label}</span>
                </p>
                <span className={styles.projectArrow} aria-hidden="true">↗</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <footer id="contact" aria-labelledby="contact-title" className={styles.close}>
        <div className={styles.sectionHead} data-rise>
          <div className={styles.chapterRule} aria-hidden="true">
            <span className={styles.chapterIndex}>04</span>
            <span className={styles.chapterLine} />
          </div>
          <h2 id="contact-title" className={styles.closeHeading}>Let&apos;s build together.</h2>
        </div>
        <a className={styles.email} href="mailto:tang.darren@gmail.com" data-rise>
          tang.darren@gmail.com
        </a>
        <ul className={styles.links} data-rise>
          {SOCIAL_LINKS.filter((link) => link.label !== 'Email').map((link) => (
            <li key={link.label}>
              <a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
            </li>
          ))}
          <li>
            <a href={RESUME_PDF_PATH} target="_blank" rel="noopener noreferrer">Resume</a>
          </li>
        </ul>
        <div className={styles.signoff}>
          <p className={styles.signoffName}>Darren Tang</p>
          <p className={styles.signoffPlace}>San Francisco</p>
        </div>
      </footer>
    </div>
  );
}
