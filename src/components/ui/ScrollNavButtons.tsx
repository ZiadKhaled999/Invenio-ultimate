import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type ScrollDirection = 'left' | 'right';

/**
 * Tracks the scroll position of a horizontal row and exposes
 * a ref, visibility flags and smooth scroll helpers.
 */
export const useScrollRow = <T extends HTMLElement = HTMLDivElement>(itemCount?: number) => {
  const ref = useRef<T | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [update, itemCount]);

  const scroll = useCallback((direction: ScrollDirection) => {
    const el = ref.current;
    if (!el) return;
    const amount = Math.max(el.clientWidth * 0.8, 240);
    el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
  }, []);

  return {
    ref,
    canLeft,
    canRight,
    update,
    scrollLeft: useCallback(() => scroll('left'), [scroll]),
    scrollRight: useCallback(() => scroll('right'), [scroll]),
  };
};

interface ScrollNavButtonsProps {
  onLeft: () => void;
  onRight: () => void;
  canLeft?: boolean;
  canRight?: boolean;
  /** Used for the aria-labels, e.g. "Cast" -> "Scroll Cast left". */
  label?: string;
  /** edge = outside on desktop, inset = always inside, lightbox = large overlay arrows. */
  position?: 'edge' | 'inset' | 'lightbox';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const positionClasses: Record<NonNullable<ScrollNavButtonsProps['position']>, { left: string; right: string }> = {
  edge: { left: 'left-0 md:-left-5', right: 'right-0 md:-right-5' },
  inset: { left: 'left-1 sm:left-2', right: 'right-1 sm:right-2' },
  lightbox: { left: 'left-4 sm:left-6', right: 'right-4 sm:right-6' },
};

const sizeClasses: Record<NonNullable<ScrollNavButtonsProps['size']>, { button: string; icon: string }> = {
  sm: { button: 'w-9 h-9 md:w-11 md:h-11', icon: 'w-4 h-4 md:w-5 md:h-5' },
  md: { button: 'w-9 h-9 md:w-14 md:h-14', icon: 'w-4 h-4 md:w-6 md:h-6' },
  lg: { button: 'w-12 h-12 sm:w-14 sm:h-14', icon: 'w-6 h-6 sm:w-8 sm:h-8' },
};

/**
 * One shared, glassmorphic left/right chevron pair for horizontal rows.
 * Drop it inside a `relative` container next to the scrollable track.
 */
export const ScrollNavButtons: React.FC<ScrollNavButtonsProps> = ({
  onLeft,
  onRight,
  canLeft = true,
  canRight = true,
  label = 'row',
  position = 'edge',
  size = 'md',
  className = '',
}) => {
  const pos = positionClasses[position];
  const sz = sizeClasses[size];

  const buttonClass = (side: string) =>
    `absolute top-1/2 -translate-y-1/2 z-30 ${pos[side as 'left' | 'right']} ${sz.button} rounded-full
     bg-white/[0.06] backdrop-blur-2xl border border-white/20 text-white
     ring-1 ring-inset ring-white/5
     flex items-center justify-center cursor-pointer
     shadow-[0_8px_30px_rgba(0,0,0,0.25)]
     transition-all duration-300 ease-out
     hover:scale-110 hover:bg-white/15 hover:border-[#E50914]/60
     hover:shadow-[0_0_24px_rgba(229,9,20,0.35)]
     active:scale-95
     disabled:opacity-25 disabled:pointer-events-none disabled:hover:scale-100
     ${className}`;

  return (
    <>
      <button
        onClick={onLeft}
        disabled={!canLeft}
        aria-label={`Scroll ${label} left`}
        className={buttonClass('left')}
      >
        <ChevronLeft className={sz.icon} />
      </button>
      <button
        onClick={onRight}
        disabled={!canRight}
        aria-label={`Scroll ${label} right`}
        className={buttonClass('right')}
      >
        <ChevronRight className={sz.icon} />
      </button>
    </>
  );
};

export default ScrollNavButtons;
