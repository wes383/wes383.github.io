"use client";

import { ChevronDown } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { EssayHeading } from "@/lib/essays";
import { linkClass } from "@/lib/ui";

/** Shortest the bar may get, so a very long contents stays draggable. */
const MIN_BAR = 24;

/** Mirrors `xl`, the width at which the contents moves beside the text. */
const BESIDE_THE_TEXT = "(min-width: 1280px)";

function subscribeToBreakpoint(onChange: () => void) {
  const query = window.matchMedia(BESIDE_THE_TEXT);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isBesideTheText() {
  return window.matchMedia(BESIDE_THE_TEXT).matches;
}

/** Undecided: a prerender has no viewport, so the markup carries both answers. */
function undecided() {
  return null;
}

/**
 * How far below the top of the viewport a heading counts as reached, in pixels.
 * A heading jumped to by its own link comes to rest at the very top of the
 * screen, so this line sits just under that: the entry lights up as the
 * heading arrives rather than after it has passed.
 */
const REACHED = 96;

/**
 * How far inside the visible list an entry is brought when it would otherwise
 * sit at an edge, in pixels. It doubles as the band along each edge that counts
 * as "at the edge": an entry deeper than this into the view is left alone. It is
 * kept wider than the fade over the top 40px, so the entry that was scrolled to
 * is never left under it.
 */
const EDGE = 48;

/**
 * Read at the moment of the jump rather than once at load: a reader can turn the
 * setting on while the essay is open, and the next link should obey it.
 */
function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * An essay's contents. Collapsible because a long essay can list a dozen
 * sections, and the toggle is a plain text button like every other control on
 * the site.
 *
 * Whether it starts open depends on where it sits: beside the text on a wide
 * screen there is room for it, in the flow above the essay on a narrow one
 * there is not. The breakpoint isn't known while the page is being prerendered,
 * so the initial state is left undecided and the markup carries both answers —
 * the CSS hides the list below `xl` until the media query subscription settles
 * it.
 *
 * From `xl` the column is capped to the viewport and scrolls on its own, so a
 * long contents never runs past the bottom of the screen. Its native scrollbar
 * is hidden and replaced by the bar below: a hairline that fades in with the
 * column, takes up no width, and can be dragged. It is held outside the box
 * rather than on its edge, because the links' `-mx-2` carries their hover
 * background all the way out — a bar at the edge would sit on top of it.
 *
 * It also tracks the reading position: as the page scrolls, the entry for the
 * section being read takes the full-strength colour and the rest stay muted, so
 * the contents doubles as a marker of how far through the essay the reader is.
 */
export function TableOfContents({
  headings,
  label,
}: {
  headings: EssayHeading[];
  label: string;
}) {
  // `null` until the breakpoint (or the reader) decides.
  const besideTheText = useSyncExternalStore<boolean | null>(
    subscribeToBreakpoint,
    isBesideTheText,
    undecided,
  );
  // A toggle the reader presses outranks the breakpoint from then on.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? besideTheText;
  const expanded = open !== false;
  const [bar, setBar] = useState<{
    height: number;
    offset: number;
    atStart: boolean;
    atEnd: boolean;
  } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; scrollTop: number } | null>(null);
  // Set while the page is carrying the reader to a section, so the column does
  // not follow it through every section on the way — see `reveal` below.
  const jumping = useRef(false);
  // The section the reader is in, or `null` while the essay's opening lines —
  // which belong to no section — are on screen.
  const [current, setCurrent] = useState<string | null>(null);

  const measure = useCallback(() => {
    const element = scroller.current;
    if (!element) return;

    const { clientHeight, scrollHeight, scrollTop } = element;
    if (scrollHeight <= clientHeight) {
      setBar(null);
      return;
    }

    const height = Math.max(
      MIN_BAR,
      (clientHeight / scrollHeight) * clientHeight,
    );
    const travel = clientHeight - height;
    const furthest = scrollHeight - clientHeight;

    setBar({
      height,
      offset: (scrollTop / furthest) * travel,
      atStart: scrollTop <= 1,
      atEnd: scrollTop >= furthest - 1,
    });
  }, []);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;

    measure();
    element.addEventListener("scroll", measure, { passive: true });

    // The list's height changes when the toggle opens or closes, and the
    // column's height follows the viewport, so watch the box and its contents.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of Array.from(element.children)) observer.observe(child);

    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [measure, open]);

  // Which section the reader is in. The headings are watched through the page's
  // own scroll rather than with an observer, because the answer isn't "which
  // heads are on screen" but "which heading was the last to pass the line" —
  // the section above the one being read stays the current one for as long as
  // its successor is still below `REACHED`.
  useEffect(() => {
    // Document order — each heading followed by the ones under it — which is
    // the order the links are drawn in, and the order the loop below relies on.
    const ids = headings.flatMap((heading) => [
      heading.id,
      ...heading.children.map((child) => child.id),
    ]);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);

    if (elements.length === 0) return;

    let frame = 0;

    const track = () => {
      frame = 0;

      // The last section of an essay can be too short to ever reach the top, so
      // it would never light up on the rule below. At the foot of the page the
      // scroll position stands in for the missing headroom.
      const limit = document.documentElement.scrollHeight - window.innerHeight;
      if (limit > 0 && window.scrollY >= limit - 1) {
        setCurrent(elements[elements.length - 1].id);
        return;
      }

      let reached: string | null = null;
      for (const element of elements) {
        if (element.getBoundingClientRect().top > REACHED) break;
        reached = element.id;
      }
      setCurrent(reached);
    };

    // A scroll fires faster than the page can be read, and the loop above
    // measures every heading, so the work is held to one pass per frame.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(track);
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [headings]);

  // From `xl` a long contents scrolls inside its own capped column, so the
  // current entry can be out of sight even though the page is tracking it
  // correctly. This brings it back only when that happens — an entry still well
  // inside the view is left where it is — and never touches the page's own
  // scroll. It glides rather than jumps: a column that snapped an entry into
  // view every few lines of reading would draw attention to itself on every one.
  const reveal = useCallback((id: string) => {
    const element = scroller.current;
    if (!element) return;
    // Not capped on a narrow screen, and short enough above `xl`: nothing to do.
    if (element.scrollHeight <= element.clientHeight) return;

    const link = Array.from(
      element.querySelectorAll<HTMLAnchorElement>("a[href]"),
    ).find((anchor) => anchor.getAttribute("href") === `#${id}`);
    if (!link) return;

    // `getBoundingClientRect` rather than `offsetTop`, since the links are
    // nested and their offset parent isn't the scrolling box. The column's own
    // limits do the clamping: the first few entries stay put at the top, and
    // the last few settle at the foot.
    const box = element.getBoundingClientRect();
    const rect = link.getBoundingClientRect();

    // How far the column has to travel, and in which direction — nothing at all
    // for an entry that is still well inside the visible part.
    let by = 0;
    if (rect.top < box.top + EDGE) {
      by = rect.top - (box.top + EDGE);
    } else if (rect.bottom > box.bottom - EDGE) {
      by = rect.bottom - (box.bottom - EDGE);
    }
    if (by === 0) return;

    // `scrollTo` rather than assigning `scrollTop`: the bar below is dragged by
    // writing `scrollTop` on every pointer move, and it must answer the pointer
    // without a lag. The smoothness belongs to this call, not to the element.
    element.scrollTo({
      top: element.scrollTop + by,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  // A jump of several sections moves `current` through each one on the way, and
  // each of those turns would scroll the column by an entry — which reads as the
  // contents running after the page. While a jump is in flight the column is
  // placed once, at the section being jumped to, and left alone until the page
  // comes to rest.
  useEffect(() => {
    if (jumping.current || !current) return;
    reveal(current);
  }, [current, reveal]);

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const element = scroller.current;
    if (!element) return;

    drag.current = { from: event.clientY, scrollTop: element.scrollTop };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const element = scroller.current;
    const origin = drag.current;
    if (!element || !origin) return;

    // The bar covers `clientHeight / scrollHeight` of the track, so the content
    // has to move by the inverse of that for the bar to track the pointer.
    element.scrollTop =
      origin.scrollTop +
      (event.clientY - origin.from) *
        (element.scrollHeight / element.clientHeight);
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  /**
   * A contents link is a move through the essay, and a jump gives that move no
   * direction: the reader lands somewhere with no sense of having travelled, and
   * in a long essay no idea whether the section was above or below where they
   * were. Scrolling there says which, and takes the same time either way.
   *
   * It stays an ordinary link underneath. The hash is written by hand because
   * preventing the default jump also prevents the one that writes it, and the
   * heading is focused — with `preventScroll`, so focus does not snap to it
   * ahead of the animation — because the browser's own jump would have moved the
   * point the next Tab continues from. Without that, Tab after a jump would walk
   * the contents instead of the essay.
   */
  function jumpTo(event: ReactMouseEvent<HTMLAnchorElement>, id: string) {
    const heading = document.getElementById(id);
    if (!heading) return;

    // A modified click opens a new tab or window, and the browser's own
    // navigation is the right one there.
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    history.pushState(null, "", `#${id}`);

    // A heading is where the reader lands rather than a control, so it asks not
    // to draw the site's focus ring — see `[data-jump-target]` in `globals.css`.
    heading.dataset.jumpTarget = "";
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });

    // The column is put in place before the page starts moving, and then left
    // alone: the entries between here and there are crossed in one movement, and
    // a column that highlighted each of them would scroll alongside the page.
    jumping.current = true;
    reveal(id);

    let settled = 0;
    const stop = () => {
      jumping.current = false;
      window.removeEventListener("scrollend", stop);
      window.clearTimeout(settled);
    };
    // The browser knows when the scroll has come to rest, but not every browser
    // says so, and a jump the reader interrupts with the wheel never rests where
    // it was sent. The timer is the one that is guaranteed to run.
    settled = window.setTimeout(stop, 1200);
    window.addEventListener("scrollend", stop, { once: true });

    heading.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }

  return (
    <div className="group xl:sticky xl:top-14">
      {/* The links carry `-mx-2`, so the box that clips them has to be 8px wider
          on each side than the column, or their hover background is cut off at
          the edge. `-mx-2` on this wrapper and `px-2` inside cancel out, so the
          text sits exactly where it did. */}
      <div className="relative -mx-2">
        <div
          ref={scroller}
          className="px-2 xl:max-h-[calc(100vh-8rem)] xl:overflow-y-auto xl:overscroll-contain xl:[scrollbar-width:none] xl:[&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="contents"
            onClick={() => setChosen(!expanded)}
            className={linkClass}
          >
            {label}
            <ChevronDown
              aria-hidden="true"
              className={[
                "ml-1 h-3.5 w-3.5 transition-transform",
                expanded ? "rotate-0" : "-rotate-90",
              ].join(" ")}
            />
          </button>

          {/* Undecided: hidden below `xl`, open at it. Decided: the row alone.
              The list stays in the DOM while closed — a height can only be
              animated, not `display` — so its links are taken out of the tab
              order by hand (`inert`); otherwise Tab would walk through a list
              nobody can see. The row is what animates, from nothing to its own
              height, and the list clips its contents on the way. */}
          <div
            className={[
              "grid transition-[grid-template-rows] duration-200 ease-[var(--ease-out)]",
              open === null
                ? "hidden xl:grid xl:grid-rows-[1fr]"
                : open
                  ? "grid-rows-[1fr]"
                  : "grid-rows-[0fr]",
            ].join(" ")}
          >
            {/* `-mx-2 px-2` widens the box that clips by the same 8px the links'
                `-mx-2` reaches out, so their hover background is cut at the
                column's edge exactly as it was when nothing clipped it at all —
                corners included. */}
            <ul
              id="contents"
              inert={!expanded}
              className="mt-2 -mx-2 min-h-0 space-y-1 overflow-hidden px-2"
            >
              {headings.map((heading) => (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    onClick={(event) => jumpTo(event, heading.id)}
                    aria-current={
                      current === heading.id ? "location" : undefined
                    }
                    className={linkClass}
                  >
                    {heading.text}
                  </a>
                  {heading.children.length > 0 ? (
                    <ul className="mt-1 space-y-1 pl-4">
                      {heading.children.map((child) => (
                        <li key={child.id}>
                          <a
                            href={`#${child.id}`}
                            onClick={(event) => jumpTo(event, child.id)}
                            aria-current={
                              current === child.id ? "location" : undefined
                            }
                            className={linkClass}
                          >
                            {child.text}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {bar && !bar.atStart ? (
          // Same softening at the top edge, dropped once the list is scrolled
          // back to its first entry.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-10 [background-image:linear-gradient(to_bottom,var(--background),transparent)]"
          />
        ) : null}

        {bar && !bar.atEnd ? (
          // Softens the line where the capped column cuts the list off. It goes
          // once the list is scrolled to the end, so nothing is masked then.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 [background-image:linear-gradient(to_top,var(--background),transparent)]"
          />
        ) : null}

        {bar ? (
          <div
            aria-hidden="true"
            onPointerDown={startDrag}
            onPointerMove={onDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              height: bar.height,
              transform: `translateY(${bar.offset}px)`,
            }}
            className="absolute top-0 -right-2 w-1 touch-none rounded-full bg-foreground-muted/20 opacity-0 transition-opacity group-hover:opacity-100"
          />
        ) : null}
      </div>
    </div>
  );
}
