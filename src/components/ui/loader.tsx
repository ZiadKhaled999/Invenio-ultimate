import React, { useId } from 'react';

interface LoaderOneProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_MAP: Record<NonNullable<LoaderOneProps['size']>, string> = {
  sm: 'w-7 h-7',
  md: 'w-11 h-11',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

const SPIRAL_PATH =
  'm 164,100 c 0,-35.346224 -28.65378,-64 -64,-64 -35.346224,0 -64,28.653776 -64,64 0,35.34622 28.653776,64 64,64 35.34622,0 64,-26.21502 64,-64 0,-37.784981 -26.92058,-64 -64,-64 -37.079421,0 -65.267479,26.922736 -64,64 1.267479,37.07726 26.703171,65.05317 64,64 37.29683,-1.05317 64,-64 64,-64';

export const LoaderOne: React.FC<LoaderOneProps> = ({ className = '', size = 'md' }) => {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const filterId = `gegga-${rawId}`;
  const linGradId = `lin-${rawId}`;
  const gradId = `grad-${rawId}`;
  const boxClass = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${boxClass} ${className}`}
      data-testid="loader-one"
      role="status"
      aria-label="Loading"
    >
      {/* Hidden SVG filter definition */}
      <svg className="w-0 h-0 absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id={filterId}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -10"
              result="inreGegga"
            />
            <feComposite in="SourceGraphic" in2="inreGegga" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Primary gooey morphing spinner */}
      <svg
        className="w-full h-full block"
        viewBox="0 0 200 200"
        style={{ filter: `url(#${filterId})` }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={linGradId}>
            <stop offset="0%" stopColor="#f700a8" />
            <stop offset="100%" stopColor="#ff8000" />
          </linearGradient>
          <linearGradient
            id={gradId}
            gradientUnits="userSpaceOnUse"
            x1="40"
            y1="40"
            x2="160"
            y2="160"
            href={`#${linGradId}`}
          />
        </defs>
        <path
          className="loader15-halvan"
          d={SPIRAL_PATH}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="23"
          strokeLinecap="round"
        />
        <circle
          className="loader15-strecken"
          cx="100"
          cy="100"
          r="64"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="23"
          strokeLinecap="round"
        />
      </svg>

      {/* Soft offset shadow layer */}
      <svg
        className="w-full h-full absolute inset-0 blur-[5px] opacity-30 translate-x-[2px] translate-y-[2px] pointer-events-none"
        viewBox="0 0 200 200"
        aria-hidden="true"
      >
        <path
          className="loader15-halvan"
          d={SPIRAL_PATH}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="23"
          strokeLinecap="round"
        />
        <circle
          className="loader15-strecken"
          cx="100"
          cy="100"
          r="64"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="23"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};

export default LoaderOne;
