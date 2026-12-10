'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { mountPriceNavigation } from './price-navigation';

export function FilmPriceFrame({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (frame.current) return mountPriceNavigation(frame.current);
  }, []);

  return <div className="film-price" ref={frame}>{children}</div>;
}
