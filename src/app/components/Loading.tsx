import React from 'react';
import { LoaderOne } from '../../components/ui/loader.js';

export const Loading: React.FC = () => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4 my-6" data-testid="loading-skeleton">
      {Array.from({ length: 12 }).map((_, idx) => (
        <div key={idx} className="aspect-[2/3] bg-[#1a1a1a] rounded-xl border border-slate-900 flex flex-col items-center justify-center gap-2">
          <LoaderOne size="sm" />
        </div>
      ))}
    </div>
  );
};
