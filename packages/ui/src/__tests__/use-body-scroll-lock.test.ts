import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useBodyScrollLock } from '../hooks/use-body-scroll-lock';

const LOCKED = 'qoe-scroll-locked';

afterEach(() => {
  document.documentElement.classList.remove(LOCKED);
});

describe('useBodyScrollLock', () => {
  it('verrouille au montage et relâche au démontage', () => {
    const { unmount } = renderHook(() => useBodyScrollLock());

    expect(document.documentElement.classList.contains(LOCKED)).toBe(true);

    unmount();

    expect(document.documentElement.classList.contains(LOCKED)).toBe(false);
  });

  it('ne verrouille pas quand `locked` est faux', () => {
    const { rerender, unmount } = renderHook(({ locked }) => useBodyScrollLock(locked), {
      initialProps: { locked: false },
    });

    expect(document.documentElement.classList.contains(LOCKED)).toBe(false);

    rerender({ locked: true });
    expect(document.documentElement.classList.contains(LOCKED)).toBe(true);

    rerender({ locked: false });
    expect(document.documentElement.classList.contains(LOCKED)).toBe(false);

    unmount();
  });

  it('reste verrouillé tant qu’une autre surcouche est ouverte', () => {
    const first = renderHook(() => useBodyScrollLock());
    const second = renderHook(() => useBodyScrollLock());

    first.unmount();
    // Le fil de pensées est fermé, le lecteur d'article est encore ouvert.
    expect(document.documentElement.classList.contains(LOCKED)).toBe(true);

    second.unmount();
    expect(document.documentElement.classList.contains(LOCKED)).toBe(false);
  });
});
