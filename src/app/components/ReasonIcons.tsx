import React from 'react';

/**
 * High-level self-contained animated SVGs (Icons8 style) with embedded CSS keyframes
 * and hardware-accelerated transforms (transform-box: fill-box; transform-origin: center).
 */

export function TvAnimatedIcon({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tv-screen-grad" x1="6" y1="8" x2="42" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
        <linearGradient id="tv-frame-grad" x1="4" y1="4" x2="44" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <style>{`
          @keyframes tvScreenPulse {
            0%, 100% { opacity: 0.9; filter: drop-shadow(0 0 3px rgba(96,165,250,0.5)); }
            50% { opacity: 1; filter: drop-shadow(0 0 8px rgba(96,165,250,0.9)); }
          }
          @keyframes tvSignalWave1 {
            0% { opacity: 0; transform: scale(0.7); }
            50% { opacity: 1; }
            100% { opacity: 0; transform: scale(1.3); }
          }
          @keyframes tvSignalWave2 {
            0% { opacity: 0; transform: scale(0.7); }
            50% { opacity: 1; }
            100% { opacity: 0; transform: scale(1.4); }
          }
          @keyframes tvPlayThrob {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.18); }
          }
          .tv-screen-layer {
            animation: tvScreenPulse 3s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .tv-signal-layer-1 {
            animation: tvSignalWave1 2.2s infinite ease-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .tv-signal-layer-2 {
            animation: tvSignalWave2 2.2s infinite ease-out 0.6s;
            transform-box: fill-box;
            transform-origin: center;
          }
          .tv-play-layer {
            animation: tvPlayThrob 2s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
        `}</style>
      </defs>

      {/* Retro/Modern Antenna */}
      <path d="M19 8 L13 2" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
      <path d="M29 8 L35 2" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
      <circle cx="13" cy="2" r="1.5" fill="#E50914" />
      <circle cx="35" cy="2" r="1.5" fill="#E50914" />

      {/* Signal ripples from antenna */}
      <path
        d="M37 1 A 7 7 0 0 1 43 7"
        stroke="#60A5FA"
        strokeWidth="1.8"
        strokeLinecap="round"
        className="tv-signal-layer-1"
      />
      <path
        d="M40 0 A 11 11 0 0 1 47 7"
        stroke="#93C5FD"
        strokeWidth="1.8"
        strokeLinecap="round"
        className="tv-signal-layer-2"
      />

      {/* TV Outer Bezel */}
      <rect x="4" y="8" width="40" height="26" rx="5" fill="url(#tv-frame-grad)" stroke="#64748B" strokeWidth="1.5" />

      {/* TV Display Screen */}
      <rect x="7" y="11" width="34" height="20" rx="3" fill="url(#tv-screen-grad)" className="tv-screen-layer" />

      {/* Display Glass Glare Reflection */}
      <path d="M8 12 L24 12 L14 30 L8 30 Z" fill="#FFFFFF" fillOpacity="0.15" />

      {/* Center Play Button Icon */}
      <g className="tv-play-layer">
        <circle cx="24" cy="21" r="5.5" fill="#000000" fillOpacity="0.35" />
        <path d="M22.5 18 L27 21 L22.5 24 Z" fill="#FFFFFF" />
      </g>

      {/* TV Stand Base */}
      <path d="M21 34 L27 34" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 34 L24 39" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
      <path d="M15 39 L33 39" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LanguagesAnimatedIcon({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lang-bubble-grad" x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="lang-sub-grad" x1="22" y1="18" x2="44" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#E50914" />
        </linearGradient>
        <style>{`
          @keyframes langBar1 { 0%, 100% { height: 6px; y: 17px; } 50% { height: 14px; y: 13px; } }
          @keyframes langBar2 { 0%, 100% { height: 14px; y: 13px; } 50% { height: 7px; y: 16.5px; } }
          @keyframes langBar3 { 0%, 100% { height: 18px; y: 11px; } 50% { height: 11px; y: 14.5px; } }
          @keyframes langBar4 { 0%, 100% { height: 9px; y: 15.5px; } 50% { height: 16px; y: 12px; } }
          @keyframes langBubbleFloat {
            0%, 100% { transform: translateY(0); }
            50% { transform: translateY(-2.5px); }
          }
          @keyframes langGlyphPulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.12); }
          }
          .lang-wave-1 { animation: langBar1 1.2s infinite ease-in-out; }
          .lang-wave-2 { animation: langBar2 1.4s infinite ease-in-out; }
          .lang-wave-3 { animation: langBar3 1.1s infinite ease-in-out; }
          .lang-wave-4 { animation: langBar4 1.3s infinite ease-in-out; }
          .lang-bubble-group {
            animation: langBubbleFloat 2.8s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .lang-glyph-layer {
            animation: langGlyphPulse 2.4s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
        `}</style>
      </defs>

      {/* Main Sound / Voice Speech Bubble */}
      <g className="lang-bubble-group">
        <path
          d="M6 10 C6 6.7 8.7 4 12 4 L30 4 C33.3 4 36 6.7 36 10 L36 24 C36 27.3 33.3 30 30 30 L16 30 L9 35 L10 30 L12 30 C8.7 30 6 27.3 6 24 Z"
          fill="url(#lang-bubble-grad)"
          stroke="#38BDF8"
          strokeWidth="1.2"
        />

        {/* Dynamic Equalizer / Speech Waveforms inside main bubble */}
        <rect x="12" y="17" width="2.6" height="6" rx="1.3" fill="#FFFFFF" className="lang-wave-1" />
        <rect x="17" y="13" width="2.6" height="14" rx="1.3" fill="#FFFFFF" className="lang-wave-2" />
        <rect x="22" y="11" width="2.6" height="18" rx="1.3" fill="#FFFFFF" className="lang-wave-3" />
        <rect x="27" y="15.5" width="2.6" height="9" rx="1.3" fill="#FFFFFF" className="lang-wave-4" />
      </g>

      {/* Overlapping Translation Badge Bubble */}
      <g className="lang-glyph-layer">
        <path
          d="M22 22 C22 19.8 23.8 18 26 18 L38 18 C40.2 18 42 19.8 42 22 L42 32 C42 34.2 40.2 36 38 36 L36 36 L38 41 L32 36 L26 36 C23.8 36 22 34.2 22 32 Z"
          fill="url(#lang-sub-grad)"
          stroke="#FDA4AF"
          strokeWidth="1.2"
        />
        {/* Universal Translation "A" Glyph */}
        <text
          x="32"
          y="30"
          fill="#FFFFFF"
          fontSize="11"
          fontWeight="bold"
          fontFamily="system-ui, sans-serif"
          textAnchor="middle"
        >
          A
        </text>
      </g>
    </svg>
  );
}

export function DevicesAnimatedIcon({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="laptop-screen" x1="4" y1="8" x2="34" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4C1D95" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
        <linearGradient id="phone-screen" x1="26" y1="16" x2="44" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#831843" />
        </linearGradient>
        <style>{`
          @keyframes devPhoneBob {
            0%, 100% { transform: translateY(0); }
            50% { transform: translateY(-3.5px); }
          }
          @keyframes devLaptopPulse {
            0%, 100% { opacity: 0.85; }
            50% { opacity: 1; filter: drop-shadow(0 0 7px rgba(124,58,237,0.8)); }
          }
          @keyframes devWifiOrbit {
            0% { transform: scale(0.9) rotate(0deg); opacity: 0.5; }
            50% { transform: scale(1.1) rotate(6deg); opacity: 1; }
            100% { transform: scale(0.9) rotate(0deg); opacity: 0.5; }
          }
          .dev-phone-group {
            animation: devPhoneBob 2.6s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .dev-laptop-screen {
            animation: devLaptopPulse 3.2s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .dev-wifi-stream {
            animation: devWifiOrbit 2.4s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
        `}</style>
      </defs>

      {/* Laptop / Large Display Device */}
      <rect x="4" y="8" width="30" height="19" rx="3" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
      <rect x="6.5" y="10.5" width="25" height="14" rx="2" fill="url(#laptop-screen)" className="dev-laptop-screen" />

      {/* Laptop Keyboard Base */}
      <path d="M1 27 L37 27 L34 30 L4 30 Z" fill="#334155" stroke="#64748B" strokeWidth="1" />
      <path d="M15 28 L23 28" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />

      {/* Wireless Cloud Stream Waves linking the devices */}
      <g className="dev-wifi-stream">
        <path d="M19 5 A 8 8 0 0 1 29 11" stroke="#A78BFA" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M22 2 A 12 12 0 0 1 34 10" stroke="#C4B5FD" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      {/* Mobile Smartphone Device floating in foreground */}
      <g className="dev-phone-group">
        <rect x="27" y="15" width="17" height="28" rx="4" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.6" />
        <rect x="29" y="18" width="13" height="21" rx="2.5" fill="url(#phone-screen)" />

        {/* Smartphone Speaker notch and Home indicator */}
        <line x1="33" y1="16.5" x2="37" y2="16.5" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="35.5" cy="40.5" r="1.2" fill="#94A3B8" />

        {/* Floating Mini Play Indicator on Mobile */}
        <polygon points="34.5,26.5 38,28.5 34.5,30.5" fill="#FFFFFF" opacity="0.9" />
      </g>
    </svg>
  );
}

export function KidsAnimatedIcon({ className = 'w-10 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="kids-face-grad" x1="10" y1="10" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#EF4444" />
        </linearGradient>
        <style>{`
          @keyframes kidsBounceAnim {
            0%, 100% { transform: translateY(0) rotate(0deg); }
            25% { transform: translateY(-3px) rotate(-3deg); }
            75% { transform: translateY(1.5px) rotate(3deg); }
          }
          @keyframes kidsStarTwinkle {
            0%, 100% { transform: scale(0.8) rotate(0deg); opacity: 0.6; }
            50% { transform: scale(1.3) rotate(45deg); opacity: 1; filter: drop-shadow(0 0 5px #FDE047); }
          }
          @keyframes kidsEyeWink {
            0%, 88%, 100% { transform: scaleY(1); }
            94% { transform: scaleY(0.12); }
          }
          @keyframes kidsCheekGlow {
            0%, 100% { opacity: 0.6; }
            50% { opacity: 0.95; }
          }
          .kids-character-group {
            animation: kidsBounceAnim 2.8s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .kids-star-layer {
            animation: kidsStarTwinkle 2.2s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .kids-eye-layer {
            animation: kidsEyeWink 3.2s infinite ease-in-out;
            transform-box: fill-box;
            transform-origin: center;
          }
          .kids-cheek-layer {
            animation: kidsCheekGlow 2.5s infinite ease-in-out;
          }
        `}</style>
      </defs>

      {/* Floating Magic Star */}
      <path
        d="M39 6 L40.5 10 L44.5 11.5 L40.5 13 L39 17 L37.5 13 L33.5 11.5 L37.5 10 Z"
        fill="#FDE047"
        className="kids-star-layer"
      />
      <circle cx="8" cy="14" r="2.5" fill="#38BDF8" opacity="0.8" />
      <circle cx="41" cy="38" r="2" fill="#EC4899" opacity="0.8" />

      {/* Cheerful Friendly Character Avatar */}
      <g className="kids-character-group">
        {/* Head */}
        <circle
          cx="24"
          cy="25"
          r="16"
          fill="url(#kids-face-grad)"
          stroke="#FCD34D"
          strokeWidth="1.8"
        />

        {/* Expressive Winking Eyes */}
        <g className="kids-eye-layer">
          <ellipse cx="18" cy="22" rx="2.5" ry="3.2" fill="#FFFFFF" />
          <circle cx="18.8" cy="22.5" r="1.5" fill="#1E293B" />
          <ellipse cx="30" cy="22" rx="2.5" ry="3.2" fill="#FFFFFF" />
          <circle cx="29.2" cy="22.5" r="1.5" fill="#1E293B" />
        </g>

        {/* Rosy Cheeks */}
        <g className="kids-cheek-layer">
          <ellipse cx="14" cy="27" rx="2.8" ry="1.6" fill="#FECDD3" />
          <ellipse cx="34" cy="27" rx="2.8" ry="1.6" fill="#FECDD3" />
        </g>

        {/* Happy Smile Curve */}
        <path
          d="M17.5 27.5 Q 24 35.5 30.5 27.5"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
        />

        {/* Cute Little Tooth */}
        <rect x="22.5" y="29.5" width="3" height="2.2" rx="0.8" fill="#FFFFFF" />
      </g>
    </svg>
  );
}
