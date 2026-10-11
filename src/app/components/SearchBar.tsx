import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchBarProps {
  query: string;
  onChange: (q: string) => void;
  placeholder?: string;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  query,
  onChange,
  placeholder = 'Search movies, TV series, actors, or genres...',
}) => {
  return (
    <div className="relative flex items-center w-full max-w-2xl mx-auto my-4 group" data-testid="search-bar">
      <Search className="w-6 h-6 text-slate-400 group-focus-within:text-red-400 absolute left-1 transition-colors pointer-events-none" />
      <input
        type="text"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full py-3.5 pl-10 pr-11 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 font-['Outfit'] font-extrabold text-lg sm:text-xl text-white placeholder:text-slate-600 placeholder:font-semibold tracking-tight transition-all"
        autoComplete="off"
      />
      {query && (
        <button
          onClick={() => onChange('')}
          className="absolute right-2 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-90"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
