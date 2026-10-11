import { createRoot } from 'react-dom/client';
import { TastePicker } from './app/components/TastePicker.js';
import { useState } from 'react';
import './index.css';

function Preview() {
  const [favs, setFavs] = useState<string[]>([]);
  return (
    <div className="min-h-screen bg-white p-16">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold text-[#333]">What are you in the mood for?</h1>
        <p className="mt-2 text-sm text-[#666]">Pick 3 titles to personalize your home.</p>
        <TastePicker audience="mature" favorites={favs} onChange={setFavs} seed="preview@example.com" />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
