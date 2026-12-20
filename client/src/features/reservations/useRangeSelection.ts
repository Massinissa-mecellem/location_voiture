import { useCallback, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

export interface SelectedRange {
  vehicleId: number;
  anchorIndex: number;
  focusIndex: number;
}

interface PointerDrag extends SelectedRange {
  pointerId: number;
  pointerType: string;
  started: boolean;
  movedBeforeStart: boolean;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
  longPressTimer?: ReturnType<typeof setTimeout>;
}

interface RangeSelectionOptions {
  dayCount: number;
  canSelect: (vehicleId: number, dayIndex: number) => boolean;
  onComplete: (range: SelectedRange) => void;
}

const EDGE_SCROLL_MARGIN = 40;
const EDGE_SCROLL_SPEED = 12;
const TOUCH_LONG_PRESS_MS = 250;

export function useRangeSelection({ dayCount, canSelect, onComplete }: RangeSelectionOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<PointerDrag | null>(null);
  const keyboardRangeRef = useRef<SelectedRange | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const [selection, setSelection] = useState<SelectedRange | null>(null);
  const [cursorPosition, setCursorPosition] = useState<{ x: number; y: number } | null>(null);
  const callbacksRef = useRef({ canSelect, onComplete });
  callbacksRef.current = { canSelect, onComplete };

  const clearLongPress = useCallback((drag: PointerDrag) => {
    if (drag.longPressTimer) {
      clearTimeout(drag.longPressTimer);
      drag.longPressTimer = undefined;
    }
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  const clearSelection = useCallback(() => {
    const drag = dragRef.current;
    if (drag) clearLongPress(drag);
    dragRef.current = null;
    keyboardRangeRef.current = null;
    stopAutoScroll();
    setSelection(null);
    setCursorPosition(null);
  }, [clearLongPress, stopAutoScroll]);

  const extendRange = useCallback((range: SelectedRange, targetIndex: number): SelectedRange => {
    const boundedIndex = Math.max(0, Math.min(dayCount - 1, targetIndex));
    const direction = Math.sign(boundedIndex - range.anchorIndex);
    if (direction === 0) return { ...range, focusIndex: range.anchorIndex };

    let focusIndex = range.anchorIndex;
    for (let index = range.anchorIndex + direction; direction > 0 ? index <= boundedIndex : index >= boundedIndex; index += direction) {
      if (!callbacksRef.current.canSelect(range.vehicleId, index)) break;
      focusIndex = index;
    }
    return { ...range, focusIndex };
  }, [dayCount]);

  const updateFromPoint = useCallback((x: number, y: number) => {
    const drag = dragRef.current;
    if (!drag?.started) return;
    const element = document.elementFromPoint(x, y);
    const cell = element?.closest<HTMLElement>(".planning-cell[data-day-index]");
    if (!cell) return;
    const dayIndex = Number(cell.dataset.dayIndex);
    const next = extendRange(drag, dayIndex);
    drag.focusIndex = next.focusIndex;
    setSelection(next);
    setCursorPosition({ x, y });
  }, [extendRange]);

  const runAutoScroll = useCallback(() => {
    const drag = dragRef.current;
    const container = containerRef.current;
    if (!drag?.started || !container) {
      animationFrameRef.current = null;
      return;
    }

    const bounds = container.getBoundingClientRect();
    let scrollDelta = 0;
    if (drag.currentX < bounds.left + EDGE_SCROLL_MARGIN) {
      scrollDelta = -EDGE_SCROLL_SPEED;
    } else if (drag.currentX > bounds.right - EDGE_SCROLL_MARGIN) {
      scrollDelta = EDGE_SCROLL_SPEED;
    }
    const nextScrollLeft = Math.max(
      0,
      Math.min(container.scrollWidth - container.clientWidth, container.scrollLeft + scrollDelta),
    );
    if (nextScrollLeft === container.scrollLeft) {
      animationFrameRef.current = null;
      return;
    }
    container.scrollLeft = nextScrollLeft;
    updateFromPoint(drag.currentX, drag.currentY);
    animationFrameRef.current = requestAnimationFrame(runAutoScroll);
  }, [updateFromPoint]);

  const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const cell = target.closest<HTMLButtonElement>(".planning-cell[data-selectable='true']");
    if (!cell) return;

    const vehicleId = Number(cell.dataset.vehicleId);
    const dayIndex = Number(cell.dataset.dayIndex);
    if (!Number.isInteger(vehicleId) || !Number.isInteger(dayIndex)) return;

    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    keyboardRangeRef.current = null;
    const drag: PointerDrag = {
      vehicleId,
      anchorIndex: dayIndex,
      focusIndex: dayIndex,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      started: event.pointerType !== "touch",
      movedBeforeStart: false,
      originX: event.clientX,
      originY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
    };
    dragRef.current = drag;

    if (drag.started) {
      setSelection(drag);
      setCursorPosition({ x: event.clientX, y: event.clientY });
    } else {
      drag.longPressTimer = setTimeout(() => {
        const current = dragRef.current;
        if (current !== drag || current.movedBeforeStart) return;
        current.started = true;
        setSelection(current);
        setCursorPosition({ x: current.currentX, y: current.currentY });
      }, TOUCH_LONG_PRESS_MS);
    }
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.currentX = event.clientX;
    drag.currentY = event.clientY;

    if (!drag.started) {
      const distance = Math.hypot(event.clientX - drag.originX, event.clientY - drag.originY);
      if (distance > 8) {
        drag.movedBeforeStart = true;
        clearLongPress(drag);
      }
      return;
    }

    event.preventDefault();
    updateFromPoint(event.clientX, event.clientY);
    if (animationFrameRef.current === null) {
      animationFrameRef.current = requestAnimationFrame(runAutoScroll);
    }
  }, [clearLongPress, runAutoScroll, updateFromPoint]);

  const onPointerUp = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    clearLongPress(drag);
    stopAutoScroll();

    if (!drag.movedBeforeStart) {
      const result = drag;
      callbacksRef.current.onComplete(result);
    }
    dragRef.current = null;
    setSelection(null);
    setCursorPosition(null);
  }, [clearLongPress, stopAutoScroll]);

  const onPointerCancel = useCallback(() => clearSelection(), [clearSelection]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const cell = target.closest<HTMLButtonElement>(".planning-cell[data-selectable='true']");
    if (!cell) {
      if (event.key === "Escape") clearSelection();
      return;
    }

    const vehicleId = Number(cell.dataset.vehicleId);
    const dayIndex = Number(cell.dataset.dayIndex);
    if (!Number.isInteger(vehicleId) || !Number.isInteger(dayIndex)) return;

    if (event.key === "Escape") {
      if (keyboardRangeRef.current || selection) {
        event.preventDefault();
        clearSelection();
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const current = keyboardRangeRef.current;
      if (current?.vehicleId === vehicleId) {
        callbacksRef.current.onComplete(current);
        keyboardRangeRef.current = null;
        setSelection(null);
      } else {
        const next = { vehicleId, anchorIndex: dayIndex, focusIndex: dayIndex };
        keyboardRangeRef.current = next;
        setSelection(next);
      }
      return;
    }

    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const current = keyboardRangeRef.current;
    if (!current || current.vehicleId !== vehicleId) return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const next = extendRange(current, current.focusIndex + direction);
    keyboardRangeRef.current = next;
    setSelection(next);
    const nextCell = containerRef.current?.querySelector<HTMLButtonElement>(
      `.planning-cell[data-vehicle-id="${vehicleId}"][data-day-index="${next.focusIndex}"]`,
    );
    nextCell?.focus();
  }, [clearSelection, extendRange, selection]);

  return {
    containerRef,
    selection,
    cursorPosition,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onKeyDown,
    clearSelection,
  };
}
