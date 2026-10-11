import React from "react";

interface LoaderOneProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}

export const LoaderOne: React.FC<LoaderOneProps> = ({ className = "", size = "md" }) => {
  const sizeClasses = {
    sm: "gap-1.5",
    md: "gap-2.5",
    lg: "gap-4",
    xl: "gap-6",
  };

  const dotSizes = {
    sm: "w-2.5 h-2.5",
    md: "w-4 h-4",
    lg: "w-6 h-6",
    xl: "w-10 h-10",
  };

  const selectedSize = sizeClasses[size] || sizeClasses.md;
  const selectedDotSize = dotSizes[size] || dotSizes.md;

  return (
    <div className={`flex items-center justify-center ${selectedSize} ${className}`} data-testid="loader-one">
      <style>{`
        @keyframes smooth-wave {
          0%, 100% {
            transform: translateY(0);
            filter: brightness(0.9);
          }
          50% {
            transform: translateY(-12px);
            filter: brightness(1.2) drop-shadow(0 0 10px rgba(255, 255, 255, 0.8));
          }
        }
        .animate-dot-1 {
          animation: smooth-wave 1.4s ease-in-out infinite;
          animation-delay: 0s;
        }
        .animate-dot-2 {
          animation: smooth-wave 1.4s ease-in-out infinite;
          animation-delay: 0.2s;
        }
        .animate-dot-3 {
          animation: smooth-wave 1.4s ease-in-out infinite;
          animation-delay: 0.4s;
        }
      `}</style>
      
      {/* Dot 1 */}
      <div className={`${selectedDotSize} rounded-full bg-gradient-to-b from-white to-neutral-200 border border-white/20 shadow-[0_0_12px_rgba(255,255,255,0.3)] animate-dot-1`} />
      
      {/* Dot 2 */}
      <div className={`${selectedDotSize} rounded-full bg-gradient-to-b from-white to-neutral-200 border border-white/20 shadow-[0_0_12px_rgba(255,255,255,0.3)] animate-dot-2`} />
      
      {/* Dot 3 */}
      <div className={`${selectedDotSize} rounded-full bg-gradient-to-b from-white to-neutral-200 border border-white/20 shadow-[0_0_12px_rgba(255,255,255,0.3)] animate-dot-3`} />
    </div>
  );
};

export default LoaderOne;
