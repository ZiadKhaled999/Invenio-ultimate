import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const svgStandard = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#111625"/>
      <stop offset="100%" stop-color="#07090e"/>
    </linearGradient>
    <linearGradient id="redRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF2E38"/>
      <stop offset="50%" stop-color="#E50914"/>
      <stop offset="100%" stop-color="#99040C"/>
    </linearGradient>
    <linearGradient id="accentGrad" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FFA8A8"/>
      <stop offset="100%" stop-color="#E50914"/>
    </linearGradient>
    <filter id="drop" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#E50914" flood-opacity="0.45"/>
    </filter>
  </defs>
  <!-- Background with subtle rounded corners -->
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  
  <!-- Outer subtle glowing ring -->
  <rect x="24" y="24" width="464" height="464" rx="96" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="2"/>
  
  <!-- Stylized cinematic 'I' monogram for INVENIO -->
  <g filter="url(#drop)">
    <!-- Left vertical red stem -->
    <path d="M 160 120 L 224 120 L 224 392 L 160 392 Z" fill="url(#redRibbon)" rx="8" />
    
    <!-- Dynamic diagonal slash folding through -->
    <path d="M 224 120 L 352 392 L 288 392 L 160 120 Z" fill="url(#accentGrad)" opacity="0.95" />
    
    <!-- Right vertical red stem -->
    <path d="M 288 120 L 352 120 L 352 392 L 288 392 Z" fill="url(#redRibbon)" rx="8" />
  </g>
  
  <!-- Lens flare dot -->
  <circle cx="352" cy="120" r="14" fill="#ffffff" opacity="0.9" filter="drop-shadow(0 0 10px #FF2E38)" />
</svg>`;

// Safe-zone maskable version: center content within 80% circle (radius ~204, padded)
const svgMaskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#111625"/>
      <stop offset="100%" stop-color="#07090e"/>
    </linearGradient>
    <linearGradient id="redRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF2E38"/>
      <stop offset="50%" stop-color="#E50914"/>
      <stop offset="100%" stop-color="#99040C"/>
    </linearGradient>
    <linearGradient id="accentGrad" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FFA8A8"/>
      <stop offset="100%" stop-color="#E50914"/>
    </linearGradient>
    <filter id="drop" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#E50914" flood-opacity="0.45"/>
    </filter>
  </defs>
  <!-- Full bleed background for Android clipping -->
  <rect width="512" height="512" fill="url(#bg)"/>
  
  <!-- Scaled down to safe zone (~70% centered, 0.7 scale around 256, 256) -->
  <g transform="translate(76.8, 76.8) scale(0.7)">
    <g filter="url(#drop)">
      <path d="M 160 120 L 224 120 L 224 392 L 160 392 Z" fill="url(#redRibbon)" rx="8" />
      <path d="M 224 120 L 352 392 L 288 392 L 160 120 Z" fill="url(#accentGrad)" opacity="0.95" />
      <path d="M 288 120 L 352 120 L 352 392 L 288 392 Z" fill="url(#redRibbon)" rx="8" />
    </g>
    <circle cx="352" cy="120" r="14" fill="#ffffff" opacity="0.9" />
  </g>
</svg>`;

async function run() {
  const publicDir = path.resolve(process.cwd(), 'public');
  
  // Write SVG icon
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), svgStandard, 'utf-8');
  console.log('Written public/icon.svg');

  // Generate 192x192
  await sharp(Buffer.from(svgStandard))
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-192x192.png'));
  console.log('Generated public/pwa-192x192.png');

  // Generate 512x512
  await sharp(Buffer.from(svgStandard))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-512x512.png'));
  console.log('Generated public/pwa-512x512.png');

  // Generate maskable 512x512
  await sharp(Buffer.from(svgMaskable))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-512x512.png'));
  console.log('Generated public/pwa-maskable-512x512.png');

  // Generate apple-touch-icon 180x180
  await sharp(Buffer.from(svgStandard))
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('Generated public/apple-touch-icon.png');

  // Generate favicon 64x64 png
  await sharp(Buffer.from(svgStandard))
    .resize(64, 64)
    .png()
    .toFile(path.join(publicDir, 'favicon.png'));
  console.log('Generated public/favicon.png');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
