import React from 'react';
import { Play } from 'lucide-react';

interface GlassPlayButtonProps {
  size?: 'sm' | 'md' | 'lg';
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  className?: string;
  /** Keep the hover scale effect driven by the parent card group. */
  groupHover?: boolean;
}

const sizes = {
  sm: { outer: 'w-9 h-9', inner: 'w-5 h-5 rounded-md', icon: 'w-3 h-3' },
  md: { outer: 'w-11 h-11', inner: 'w-7 h-7 rounded-lg', icon: 'w-3.5 h-3.5' },
  lg: { outer: 'w-12 h-12', inner: 'w-8 h-8 rounded-lg', icon: 'w-4 h-4' },
};

/**
 * Shared glass play affordance used on movie/TV card hovers.
 * Glass shell, no dark scrim — only the inner rounded rectangle is red.
 */
export const GlassPlayButton: React.FC<GlassPlayButtonProps> = ({
  size = 'md',
  onClick,
  title = 'Play',
  className = '',
  groupHover = true,
}) => {
  const s = sizes[size];
  const inner = (
    <div
      className={`${s.outer} rounded-full bg-white/10 backdrop-blur-2xl border border-white/25
        ring-1 ring-inset ring-white/10 flex items-center justify-center
        shadow-[0_8px_30px_rgba(0,0,0,0.25)]
        ${groupHover ? 'group-hover:scale-110' : ''} hover:scale-110 active:scale-95
        transition-transform duration-300 ${className}`}
    >
      <div className={`${s.inner} bg-[#E50914] flex items-center justify-center text-white shadow-lg`}>
        <Play className={`${s.icon} fill-current ml-0.5`} />
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} aria-label={title} className="cursor-pointer">
        {inner}
      </button>
    );
  }

  return inner;
};

export default GlassPlayButton;
