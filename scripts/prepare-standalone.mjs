import { cpSync, existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const output = '.next/standalone';
// Credentials come from runtime variables, never the packaged build.
for (const file of ['.env', '.env.production', '.env.local', '.env.production.local']) {
  rmSync(join(output, file), { force: true });
}

const entry = output + '/server.js';
if (!statSync(entry, { throwIfNoEntry: false })?.isFile()) {
  throw new Error('Missing ' + entry + '. Check the repository root and Next.js output configuration.');
}
for (const path of ['.next/static', 'public']) {
  if (existsSync(path)) cpSync(path, join(output, path), { recursive: true });
}
console.log('Verified standalone server: ' + entry);
