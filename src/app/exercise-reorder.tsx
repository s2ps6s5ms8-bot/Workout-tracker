"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

const REORDER_HINT_KEY = "trainz.reorderHintDismissed";
const REORDER_HINT_EVENT = "trainz-reorder-hint";
let reorderHintDismissedInMemory = false;

function reorderHintDismissed(): boolean {
  if (reorderHintDismissedInMemory) return true;
  try {
    return window.localStorage.getItem(REORDER_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissReorderHint() {
  reorderHintDismissedInMemory = true;
  try {
    window.localStorage.setItem(REORDER_HINT_KEY, "1");
  } catch {
    // Keep the hint hidden for this session even if storage is unavailable.
  }
  window.dispatchEvent(new Event(REORDER_HINT_EVENT));
}

export function ReorderHint({ exerciseCount }: { exerciseCount: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(!reorderHintDismissed());
    sync();
    window.addEventListener(REORDER_HINT_EVENT, sync);
    return () => window.removeEventListener(REORDER_HINT_EVENT, sync);
  }, []);

  if (exerciseCount < 2 || !visible) return null;
  return <p className="reorder-hint">Drag ⋮⋮ to reorder</p>;
}

export function reorderByKeys<T extends { key: string }>(items: T[], keys: string[]): T[] {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const next = keys.flatMap((key) => {
    const item = byKey.get(key);
    return item ? [item] : [];
  });
  return next.length === items.length ? next : items;
}

export function useExerciseReorder(keys: string[], onReorder: (nextKeys: string[]) => void) {
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const keysRef = useRef(keys);
  const onReorderRef = useRef(onReorder);
  const dragRef = useRef<{ key: string; pointerId: number; clientY: number } | null>(null);
  const reorderedRef = useRef(false);
  const scrollFrame = useRef<number | null>(null);
  keysRef.current = keys;
  onReorderRef.current = onReorder;

  function stopAutoScroll() {
    if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  }

  function autoScroll() {
    const drag = dragRef.current;
    const scroller = document.querySelector("[data-app-scroll]");
    if (!drag || !(scroller instanceof HTMLElement)) {
      scrollFrame.current = null;
      return;
    }
    const box = scroller.getBoundingClientRect();
    const edge = 64;
    if (drag.clientY < box.top + edge) scroller.scrollTop -= 16;
    else if (drag.clientY > box.bottom - edge) scroller.scrollTop += 16;
    scrollFrame.current = window.requestAnimationFrame(autoScroll);
  }

  function finishDrag() {
    stopAutoScroll();
    if (reorderedRef.current) dismissReorderHint();
    reorderedRef.current = false;
    dragRef.current = null;
    setDraggingKey(null);
  }

  function onGripPointerDown(key: string, event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { key, pointerId: event.pointerId, clientY: event.clientY };
    setDraggingKey(key);
    stopAutoScroll();
    scrollFrame.current = window.requestAnimationFrame(autoScroll);
  }

  function onGripPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    drag.clientY = event.clientY;
    const group = event.currentTarget.closest("[data-reorder-group]");
    if (!group) return;
    const rows = [...group.querySelectorAll<HTMLElement>("[data-exercise-key]")];
    const list = keysRef.current;
    const from = list.indexOf(drag.key);
    if (from < 0) return;
    let target = from;
    for (const row of rows) {
      const key = row.dataset.exerciseKey;
      if (!key || !list.includes(key)) continue;
      const box = row.getBoundingClientRect();
      const index = list.indexOf(key);
      if (event.clientY < box.top + box.height / 2) {
        target = index;
        break;
      }
      target = index;
    }
    if (target === from) return;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    reorderedRef.current = true;
    onReorderRef.current(next);
  }

  function onGripPointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finishDrag();
  }

  return {
    draggingKey,
    gripProps: (key: string) => ({
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => onGripPointerDown(key, event),
      onPointerMove: onGripPointerMove,
      onPointerUp: onGripPointerUp,
      onPointerCancel: onGripPointerUp,
    }),
  };
}

export function ExerciseGrip({
  dragging,
  ...props
}: {
  dragging?: boolean;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className={`exercise-grip${dragging ? " dragging" : ""}`}
      aria-label="Reorder exercise"
      onClick={(event) => event.stopPropagation()}
      {...props}
    >
      ⋮⋮
    </button>
  );
}
