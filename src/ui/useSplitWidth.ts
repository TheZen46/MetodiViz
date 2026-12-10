import React, { useEffect, useState } from 'react';

const SPLIT_WIDTH_KEY = 'metodiviz.splitWidth.v1';
const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 300;
const MAX_WIDTH = 640;

function clampWidth(w: number): number {
  const viewportCap =
    typeof window !== 'undefined' && window.innerWidth >= 720
      ? Math.max(MIN_WIDTH, window.innerWidth - 360)
      : MAX_WIDTH;
  return Math.max(MIN_WIDTH, Math.min(Math.min(MAX_WIDTH, viewportCap), Math.round(w)));
}

function loadSavedWidth(): number {
  try {
    const raw = window.localStorage.getItem(SPLIT_WIDTH_KEY);
    if (!raw) return DEFAULT_WIDTH;
    const n = Number(raw);
    return Number.isFinite(n) ? clampWidth(n) : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

export function useSplitWidth() {
  const [splitWidth, setSplitWidth] = useState<number>(loadSavedWidth);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SPLIT_WIDTH_KEY, String(splitWidth));
    } catch {
      // Ignore storage quota errors
    }
  }, [splitWidth]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = splitWidth;
    setIsResizing(true);

    const handleMove = (ev: PointerEvent) => {
      setSplitWidth(clampWidth(startWidth + (ev.clientX - startX)));
    };

    const handleUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitWidth((w) => clampWidth(w - 20));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitWidth((w) => clampWidth(w + 20));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSplitWidth(DEFAULT_WIDTH);
    }
  };

  const onDoubleClick = () => {
    setSplitWidth(DEFAULT_WIDTH);
  };

  return {
    splitWidth,
    isResizing,
    onPointerDown,
    onKeyDown,
    onDoubleClick,
  };
}
