import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Layout from '@/components/layout/Layout';
import HomePage from '@/views/HomePage';
import { renderWithProviders } from '@/test/render';

describe('Homepage intro', () => {
  it('shows the introduction, then the timeline, projects and contact, without the header', () => {
    renderWithProviders(<Layout><HomePage /></Layout>, { initialPath: '/' });

    const hero = document.getElementById('home') as HTMLElement;
    expect(within(hero).getByRole('heading', { level: 1, name: 'Darren Tang' })).toBeVisible();
    expect(within(hero).getByText('Software Engineer', { ignore: '[aria-hidden="true"] *' })).toBeInTheDocument();
    expect(within(hero).getByText('San Francisco', { ignore: '[aria-hidden="true"] *' })).toBeInTheDocument();
    expect(screen.queryByText('I build AI tools for real workflows.')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Portfolio intro' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'My Journey' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'AI Agent Development Intern' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'University of Wisconsin, Madison' })).toBeInTheDocument();
    const timeline = screen.getByRole('list', { name: 'My Journey timeline' });
    const entries = within(timeline).getAllByRole('listitem');
    expect(entries).toHaveLength(8);
    expect(within(timeline).getByRole('img', { name: /Darren Tang in a suit/ })).toBeInTheDocument();
    expect(within(timeline).getAllByText('Education')).toHaveLength(3);
    expect(within(timeline).getAllByText('Work')).toHaveLength(4);
    expect(entries.slice(1).map(entry => within(entry).getByRole('heading').textContent)).toEqual([
      'Mission San Jose High School',
      'University of Wisconsin, Madison',
      'Full Stack Software Engineer Intern',
      'Santa Clara University',
      'Artificial Intelligence Analyst',
      'AI Agent Development Intern',
      'Incoming Graduate Researcher',
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tempest/ })).toHaveAttribute('href', 'https://github.com/tangdarren/stock-market-dashboard');
    expect(screen.getByRole('link', { name: 'tang.darren@gmail.com' })).toHaveAttribute('href', 'mailto:tang.darren@gmail.com');
    expect(screen.queryByRole('button', { name: /back to top/i })).not.toBeInTheDocument();
  });

  it('hides the More button after scrolling down and shows it again at the top of the hero', () => {
    renderWithProviders(<HomePage />);
    const more = screen.getByRole('link', { name: 'Scroll to education and work' });
    expect(more).not.toHaveAttribute('data-hidden');

    act(() => {
      Object.defineProperty(window, 'scrollY', { value: 40, configurable: true });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(more).toHaveAttribute('data-hidden', 'true');
    expect(more).toHaveAttribute('aria-hidden', 'true');
    expect(more).toHaveAttribute('tabindex', '-1');

    act(() => {
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(more).not.toHaveAttribute('data-hidden');
    expect(more).not.toHaveAttribute('aria-hidden');
    expect(more).not.toHaveAttribute('tabindex');
  });
});


describe('More photos', () => {
  it('opens the gallery with every moment from the journey header button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HomePage />);

    const button = screen.getByRole('button', { name: /More photos/ });
    expect(document.getElementById('experience')).toContainElement(button);
    await user.click(button);

    const dialog = document.querySelector('dialog');
    expect(dialog).toHaveAttribute('open');
    for (const title of ['Visiting Meta', 'Hiking', 'Basketball', 'High school debate', 'Early experiments']) {
      expect(within(dialog as HTMLElement).getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
    expect(within(dialog as HTMLElement).getAllByRole('img')).toHaveLength(11);
  });
});

describe('Intro loading lifecycle', () => {
  const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
    else Reflect.deleteProperty(document, 'fonts');
  });

  function holdFonts() {
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready },
    });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    return release;
  }

  it('waits for the font before revealing the hero, then finishes after typing the location', async () => {
    vi.useFakeTimers();
    const release = holdFonts();
    renderWithProviders(<HomePage />);

    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'loading');
    expect(screen.getByRole('status', { name: 'Loading portfolio' })).toBeInTheDocument();

    await act(async () => { release(); });
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'revealing');
    // The cursor types the location after the name lands, then finishes.
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'revealing');
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'complete');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('escapes stalled loading and completes even when the reveal stalls', async () => {
    vi.useFakeTimers();
    holdFonts();
    renderWithProviders(<HomePage />);

    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'revealing');
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'complete');
  });

  it('bypasses the loader for reduced motion without waiting for fonts', async () => {
    vi.useFakeTimers();
    holdFonts();
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true });
    renderWithProviders(<HomePage />);

    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(document.getElementById('home')).toHaveAttribute('data-phase', 'complete');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Darren Tang' })).toBeVisible();
  });
});
