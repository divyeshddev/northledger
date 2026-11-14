import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildTokensCss } from '../src/css.ts';

writeFileSync(fileURLToPath(new URL('../tokens.css', import.meta.url)), buildTokensCss());
console.log('tokens.css written');
