"use client";

import { useRef, useState, type PointerEvent } from "react";

export type AppTab = "log" | "splits" | "progress";

const TABS: { id: AppTab; label: string }[] = [
  { id: "log", label: "Log" },
  { id: "splits", label: "Splits" },
  { id: "progress", label: "Progress" },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function TabBar({
  tab,
  logLabel,
  progressNotice = false,
  minimized = false,
  onExpand,
  onChange,
}: {
  tab: AppTab;
  logLabel: string;
  progressNotice?: boolean;
  minimized?: boolean;
  onExpand?: () => void;
  onChange: (tab: AppTab) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef({
    pointerId: -1,
    startX: 0,
    moved: false,
  });
  const [dragX, setDragX] = useState<number | null>(null);
  const activeIndex = Math.max(
    0,
    TABS.findIndex((item) => item.id === tab),
  );

  function metrics() {
    const track = trackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    const pad = 5;
    const slot = (rect.width - pad * 2) / TABS.length;
    return { rect, pad, slot };
  }

  function indexFromClientX(clientX: number) {
    const box = metrics();
    if (!box) return activeIndex;
    const x = clientX - box.rect.left - box.pad;
    return clamp(Math.floor(x / box.slot), 0, TABS.length - 1);
  }

  function dragOffset(clientX: number) {
    const box = metrics();
    if (!box) return 0;
    const x = clientX - box.rect.left - box.pad - box.slot / 2;
    return clamp(x, 0, box.slot * (TABS.length - 1));
  }

  function selectIndex(index: number) {
    const next = TABS[index];
    if (next) onChange(next.id);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if (minimized) {
      onExpand?.();
      return;
    }
    const track = trackRef.current;
    if (!track) return;
    track.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, moved: false };
    selectIndex(indexFromClientX(event.clientX));
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < 6) return;
    drag.moved = true;
    setDragX(dragOffset(event.clientX));
    selectIndex(indexFromClientX(event.clientX));
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;
    if (drag.moved) selectIndex(indexFromClientX(event.clientX));
    dragRef.current = { pointerId: -1, startX: 0, moved: false };
    setDragX(null);
    const track = trackRef.current;
    if (track?.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
  }

  const indicatorStyle =
    dragX === null
      ? { transform: `translateX(${activeIndex * 100}%)` }
      : { transform: `translateX(${dragX}px)`, transition: "none" };

  return (
    <nav className={`nav${minimized ? " minimized" : ""}`} aria-label="Main">
      {minimized ? (
        <button type="button" className="nav-mini" onClick={() => onExpand?.()}>
          {tab === "log" ? logLabel : tab === "splits" ? "Splits" : "Progress"}
          {progressNotice ? <span className="nav-notice" aria-label="New weekly recap" /> : null}
        </button>
      ) : (
      <div
        ref={trackRef}
        className={`nav-pill${dragX !== null ? " dragging" : ""}`}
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
              onClick={() => onChange(item.id)}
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
      )}
    </nav>
  );
}
