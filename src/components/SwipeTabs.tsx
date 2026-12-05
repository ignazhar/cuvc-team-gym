import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Tabs } from './ui.tsx';

type Dir = 1 | -1; // 1 = next tab (finger moves left), -1 = previous tab

const EASE = 'cubic-bezier(.2,.8,.2,1)';
/** Swipes that start on these are left to the element itself. */
const IGNORE = 'input, textarea, select, [contenteditable], [data-no-swipe]';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True if something between `el` and `zone` scrolls sideways on its own, like a wide chart. */
function scrollsSideways(el: Element | null, zone: Element) {
  for (; el && el !== zone; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const { overflowX } = getComputedStyle(el);
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
  }
  return false;
}

/**
 * The tab bar plus its panel. On touch screens you can also swipe left or right
 * to move between tabs: the panel follows your finger, and a long or quick
 * enough swipe switches tab. Vertical scrolling and pinch zoom work as normal.
 */
export function SwipeTabs<T extends string>({
  value,
  options,
  onChange,
  children,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  children: ReactNode;
}) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const index = options.findIndex((o) => o.value === value);
  const prevIndex = useRef(index);

  // The touch listeners are bound once; they read the latest tab through this ref.
  const step = useRef<{ can: (dir: Dir) => boolean; go: (dir: Dir) => void }>({ can: () => false, go: () => {} });
  useLayoutEffect(() => {
    step.current = {
      can: (dir) => !!options[index + dir],
      go: (dir) => onChange(options[index + dir].value),
    };
  });

  // Slide the new panel in from the side it came from, for taps and swipes alike.
  useLayoutEffect(() => {
    const zone = zoneRef.current;
    const panel = panelRef.current;
    const dir = Math.sign(index - prevIndex.current);
    prevIndex.current = index;
    if (!zone || !panel || !dir) return;
    panel.style.transform = '';
    // Swiping deep in a long feed: bring the tab bar back into view.
    const top = zone.getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top: top - 8 });
    if (reducedMotion()) return;
    panel.animate(
      [
        { transform: `translateX(${dir * 28}%)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 240, easing: EASE },
    );
  }, [index]);

  useEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    // The gesture in progress. `axis` is decided once the finger has moved 10px.
    let g: { x: number; y: number; t: number; axis: 'x' | 'y' | null; dx: number; shown: number } | null = null;

    const drag = (px: number) => {
      const panel = panelRef.current;
      if (panel) panel.style.transform = px ? `translateX(${px}px)` : '';
    };
    const springBack = (from: number) => {
      drag(0);
      if (from && !reducedMotion()) {
        panelRef.current?.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], {
          duration: 200,
          easing: EASE,
        });
      }
    };

    const onStart = (e: TouchEvent) => {
      g = null;
      if (e.touches.length !== 1) return;
      const target = e.target as Element;
      if (target.closest(IGNORE) || scrollsSideways(target, zone)) return;
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, t: e.timeStamp, axis: null, dx: 0, shown: 0 };
    };

    const onMove = (e: TouchEvent) => {
      if (!g) return;
      if (e.touches.length !== 1) return onCancel(); // a second finger: probably zooming
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.hypot(dx, dy) < 10) return;
        g.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      }
      if (g.axis !== 'x') return;
      g.dx = dx;
      // Past the first or last tab the panel only gives a little, like a rubber band.
      g.shown = step.current.can(dx < 0 ? 1 : -1) ? dx : dx / 4;
      drag(g.shown);
    };

    const onEnd = (e: TouchEvent) => {
      const s = g;
      g = null;
      if (s?.axis !== 'x') return;
      const dir: Dir = s.dx < 0 ? 1 : -1;
      const dist = Math.abs(s.dx);
      const speed = dist / Math.max(1, e.timeStamp - s.t); // px per ms
      const far = dist > Math.min(100, zone.clientWidth * 0.25);
      const flick = dist > 40 && speed > 0.5;
      if (step.current.can(dir) && (far || flick)) {
        drag(0);
        step.current.go(dir); // the tab change slides the new panel in
      } else {
        springBack(s.shown);
      }
    };

    const onCancel = () => {
      const s = g;
      g = null;
      if (s?.axis === 'x') springBack(s.shown);
    };

    const opts = { passive: true };
    zone.addEventListener('touchstart', onStart, opts);
    zone.addEventListener('touchmove', onMove, opts);
    zone.addEventListener('touchend', onEnd, opts);
    zone.addEventListener('touchcancel', onCancel, opts);
    return () => {
      zone.removeEventListener('touchstart', onStart);
      zone.removeEventListener('touchmove', onMove);
      zone.removeEventListener('touchend', onEnd);
      zone.removeEventListener('touchcancel', onCancel);
    };
  }, []);

  return (
    // Wider than the page column by its padding so a sliding panel runs to the
    // screen edge before it's clipped. pan-y: the browser keeps vertical
    // scrolling and pinch zoom, and leaves sideways moves to us.
    <div
      ref={zoneRef}
      className="-mx-4 min-h-[65dvh] touch-pan-y touch-pinch-zoom overflow-x-clip px-4"
    >
      <Tabs value={value} onChange={onChange} options={options} />
      <div ref={panelRef}>{children}</div>
    </div>
  );
}
