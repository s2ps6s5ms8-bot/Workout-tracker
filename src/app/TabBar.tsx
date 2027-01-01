"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";

export type AppTab = "log" | "splits" | "progress";

const TABS: { id: AppTab; label: string }[] = [
  { id: "log", label: "Log" },
  { id: "splits", label: "Splits" },
  { id: "progress", label: "Progress" },
];

type HitBox = {
  left: number;
  pad: number;
  slot: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function TabBar({
  tab,
  logLabel,
  progressNotice = false,
  onChange,
}: {
  tab: AppTab;
  logLabel: string;
  progressNotice?: boolean;
  onChange: (tab: AppTab) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({
    pointerId: -1,
    startX: 0,
    moved: false,
    box: null as HitBox | null,
    ignoreClickUntil: 0,
  });
  const [dragX, setDragX] = useState<number | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [portal, setPortal] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const activeIndex = Math.max(
    0,
    TABS.findIndex((item) => item.id === tab),
  );

  useEffect(() => {
    const media = window.matchMedia("(max-width: 799px)");
    const sync = () => setPortal(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const dock = document.getElementById("nav-dock");
    const app = document.querySelector(".app");
    if (!(dock instanceof HTMLElement) || !(app instanceof HTMLElement)) return;
    const sync = () => app.style.setProperty("--tab-dock", `${Math.round(dock.getBoundingClientRect().height)}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [portal, keyboardOpen, minimized]);

  useEffect(() => {
    setMinimized(false);
  }, [tab]);

  useEffect(() => {
    const scroller = document.querySelector("[data-app-scroll]");
    const scrollTarget: HTMLElement | Window = scroller instanceof HTMLElement ? scroller : window;
    let lastY = scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY;
    let travel = 0;
    function currentY() {
      return scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY;
    }
    function onScroll() {
      const y = currentY();
      const delta = y - lastY;
      lastY = y;
      if (delta === 0) return;
      travel = Math.sign(delta) === Math.sign(travel) || travel === 0 ? travel + delta : delta;
      if (travel > 36 && y > 48) {
        setMinimized(true);
        travel = 0;
      } else if (travel < -28) {
        setMinimized(false);
        travel = 0;
      }
    }
    function onClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const toggle = target.closest("[aria-expanded]");
      if (toggle?.getAttribute("aria-expanded") === "false") setMinimized(true);
    }
    scrollTarget.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick);
    return () => {
      scrollTarget.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick);
    };
  }, [portal]);

  useEffect(() => {
    function isField(target: EventTarget | null) {
      return target instanceof HTMLElement && target.matches("input, textarea, select");
    }
    function syncKeyboard() {
      const viewport = window.visualViewport;
      const shrunk = viewport ? window.innerHeight - viewport.height > 120 : false;
      setKeyboardOpen(isField(document.activeElement) || shrunk);
    }
    function onFocusOut() {
      window.setTimeout(() => {
        syncKeyboard();
        window.scrollTo(0, window.scrollY);
        const scroller = document.querySelector("[data-app-scroll]");
        if (scroller instanceof HTMLElement) scroller.scrollTop = scroller.scrollTop;
      }, 0);
    }
    document.addEventListener("focusin", syncKeyboard);
    document.addEventListener("focusout", onFocusOut);
    window.visualViewport?.addEventListener("resize", syncKeyboard);
    window.visualViewport?.addEventListener("scroll", syncKeyboard);
    return () => {
      document.removeEventListener("focusin", syncKeyboard);
      document.removeEventListener("focusout", onFocusOut);
      window.visualViewport?.removeEventListener("resize", syncKeyboard);
      window.visualViewport?.removeEventListener("scroll", syncKeyboard);
    };
  }, []);

  function readBox(): HitBox | null {
    const track = trackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    const pad = minimized ? 3 : 5;
    const slot = (rect.width - pad * 2) / TABS.length;
    return { left: rect.left, pad, slot };
  }

  function indexFromClientX(clientX: number, box: HitBox | null) {
    if (!box || box.slot <= 0) return activeIndex;
    const x = clientX - box.left - box.pad;
    return clamp(Math.floor(x / box.slot), 0, TABS.length - 1);
  }

  function dragOffset(clientX: number, box: HitBox | null) {
    if (!box) return 0;
    const x = clientX - box.left - box.pad - box.slot / 2;
    return clamp(x, 0, box.slot * (TABS.length - 1));
  }

  function selectIndex(index: number) {
    const next = TABS[index];
    if (next && next.id !== tab) onChange(next.id);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const track = trackRef.current;
    if (!track) return;
    track.setPointerCapture(event.pointerId);
    const box = readBox();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      moved: false,
      box,
      ignoreClickUntil: Date.now() + 700,
    };
    selectIndex(indexFromClientX(event.clientX, box));
    setMinimized(false);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < 6) return;
    drag.moved = true;
    setDragX(dragOffset(event.clientX, drag.box));
    selectIndex(indexFromClientX(event.clientX, drag.box));
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;
    selectIndex(indexFromClientX(event.clientX, drag.box));
    setMinimized(false);
    dragRef.current = {
      pointerId: -1,
      startX: 0,
      moved: false,
      box: null,
      ignoreClickUntil: Date.now() + 700,
    };
    setDragX(null);
    const track = trackRef.current;
    if (track?.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
  }

  const indicatorStyle =
    dragX === null
      ? { transform: `translateX(${activeIndex * 100}%)` }
      : { transform: `translateX(${dragX}px)`, transition: "none" };

  const nav = (
    <nav className={`nav${minimized ? " minimized" : ""}${keyboardOpen ? " keyboard-open" : ""}`} aria-label="Main">
      <div
        ref={trackRef}
        className={`nav-pill${minimized ? " minimized" : ""}${dragX !== null ? " dragging" : ""}`}
        role="tablist"
        aria-label="Main"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <span className="nav-indicator" style={indicatorStyle} aria-hidden="true" />
        {TABS.map((item) => {
          const label = item.id === "log" ? logLabel : item.label;
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="nav-btn"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                if (Date.now() < dragRef.current.ignoreClickUntil) return;
                onChange(item.id);
                setMinimized(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                event.preventDefault();
                const delta = event.key === "ArrowRight" ? 1 : -1;
                const next = TABS[clamp(activeIndex + delta, 0, TABS.length - 1)];
                if (next) onChange(next.id);
              }}
            >
              {label}
              {item.id === "progress" && progressNotice ? (
                <span className="nav-notice" aria-label="New weekly recap" />
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );

  const dock = portal && typeof document !== "undefined" ? document.getElementById("nav-dock") : null;
  if (dock) return createPortal(nav, dock);
  return nav;
}
