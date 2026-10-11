import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  AVATAR_STYLES,
  createConfig,
  loadStyleSchema,
  renderAvatar,
  sanitizeOptions,
} from './src/app/lib/dicebear.js';
import { ProfileCustomizationScreen } from './src/app/components/ProfileCustomizationScreen.js';

const profile = { id: 'p1', name: 'Alex', avatar: '/oti.png' };
let failures = 0;
const check = (label: string, ok: boolean, extra = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
};

for (const id of AVATAR_STYLES) {
  const schema = await loadStyleSchema(id);
  check(
    `${id}: schema`,
    schema.components.length > 0,
    `${schema.components.length} components, ${schema.colors.length} colours`
  );

  // Build an option set from every real variant + palette entry, then render.
  const options: Record<string, string | number> = {};
  for (const c of schema.components) {
    options[`${c.name}Variant`] = c.variants[0];
    if (c.hasProbability) options[`${c.name}Probability`] = 100;
  }
  for (const c of schema.colors) {
    if (c.palette[0]) options[`${c.name}Color`] = c.palette[0];
  }
  const clean = sanitizeOptions(schema, options);
  const uri = await renderAvatar({ style: id, seed: 'test', options: clean });
  check(`${id}: renders fully customised`, uri.startsWith('data:image/svg+xml'), `${uri.length}b`);
}

// The exact bug that broke everything: invalid options must not throw.
const schema = await loadStyleSchema('adventurer');
const hostile = sanitizeOptions(schema, {
  mouthVariant: 'notARealVariant',
  skinVariant: 'variant01',
  mouthProbability: 999,
  backgroundColor: 'transparent',
  bogusKey: 'x',
});
check('strips invalid variant', hostile.mouthVariant === undefined, JSON.stringify(hostile));
check('strips invalid color', hostile.backgroundColor === undefined);
check('clamps out-of-range probability', hostile.mouthProbability === 100, String(hostile.mouthProbability));
const survived = await renderAvatar({ style: 'adventurer', seed: 's', options: hostile });
check('survives hostile options', survived.startsWith('data:image/svg+xml'));

const screen = renderToString(
  React.createElement(ProfileCustomizationScreen, {
    profile,
    onBack: () => {},
    onSave: () => {},
  })
);
check('screen renders', screen.includes('profile-customization-screen'));
check('lists all styles', AVATAR_STYLES.every((s) => screen.includes(`>${s}<`)));

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);