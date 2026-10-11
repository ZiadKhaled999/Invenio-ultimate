import React from 'react';

interface EmptyStateProps {
  message?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  message = 'No titles found.',
}) => {
  return (
    <div className="py-16 flex flex-col items-center justify-center text-center p-6 bg-[#181818]/60 rounded-2xl my-8 border border-slate-800/60" data-testid="empty-state">
      <img 
        src="/oti3.png" 
        alt="Empty" 
        className="w-24 sm:w-32 h-auto max-h-32 object-contain drop-shadow-xl mb-4 select-none pointer-events-none" 
      />
      <p className="text-base font-semibold text-slate-300">{message}</p>
    </div>
  );
};

