import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  message = 'An error occurred while loading content.',
  onRetry,
}) => {
  return (
    <div className="py-20 flex flex-col items-center justify-center text-center p-6 bg-[#181818] rounded-md my-8 border border-slate-800" data-testid="error-state">
      <AlertCircle className="w-12 h-12 text-[#E50914] mb-3" />
      <p className="text-base font-bold text-white mb-2">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-2 px-5 py-2 bg-[#E50914] hover:bg-rose-700 text-white font-bold text-xs rounded transition-colors flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
};
