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
  sm: { outer: 'w-9 h-9', icon: 'w-4 h-4' },
  md: { outer: 'w-11 h-11', icon: 'w-5 h-5' },
  lg: { outer: 'w-12 h-12', icon: 'w-6 h-6' },
};

/**
 * Shared glass play affordance used on movie/TV card hovers.
 * Glass shell, no dark scrim — just a clean white play triangle inside.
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
      <Play className={`${s.icon} fill-white text-white ml-0.5 drop-shadow-md`} />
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
