import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';

export interface GlassmorphicSelectOption {
  value: string;
  label: string;
}

interface GlassmorphicSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: GlassmorphicSelectOption[];
  className?: string;
  placeholder?: string;
}

export const GlassmorphicSelect: React.FC<GlassmorphicSelectProps> = ({
  value,
  onChange,
  options,
  className = '',
  placeholder = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) || (placeholder ? null : options[0]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-block text-left shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`bg-black/60 backdrop-blur-xl border border-white/10 hover:bg-black/80 hover:border-white/20 text-white text-xs font-bold pl-4 pr-9 py-2.5 rounded-xl flex items-center justify-between gap-2.5 focus:outline-none cursor-pointer transition-all active:scale-95 shadow-md ${className}`}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-white' : ''}`} />
      </button>

      {isOpen && (
        <>
          {/* Mobile Bottom Sheet Drawer */}
          <div
            className="sm:hidden fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end justify-center animate-fadeIn"
            onClick={() => setIsOpen(false)}
          >
            <div
              className="w-full bg-[#181514] border-t border-white/20 rounded-t-[32px] p-5 pb-8 flex flex-col gap-3 animate-slideUp max-h-[70vh] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 cursor-pointer" onClick={() => setIsOpen(false)} />
              <div className="max-h-[55vh] overflow-y-auto scrollbar-none flex flex-col gap-1.5 pr-1">
                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setIsOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#E50914] text-white shadow-lg'
                          : 'bg-white/5 border border-white/10 text-zinc-300 active:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Desktop Floating Menu */}
          <div className="hidden sm:block absolute right-0 mt-2 z-[9999] min-w-[190px] w-max max-w-[calc(100vw-2rem)] bg-[#0c0e14]/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-[0_16px_50px_rgba(0,0,0,0.95)] p-1.5 animate-fadeIn">
            <div className="max-h-60 overflow-y-auto scrollbar-none flex flex-col gap-0.5">
              {options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer ${
                      isSelected
                        ? 'bg-[#E50914] text-white font-black shadow-md'
                        : 'text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
