// import { accessSync, cpSync, existsSync, rmSync } from 'node:fs';
// import { join } from 'node:path';

// const output = join('.next', 'standalone');
// accessSync(join(output, 'server.js'));

// // Next.js copies build-time env files. Supply secrets at runtime instead.
// for (const file of ['.env', '.env.production', '.env.local', '.env.production.local']) {
//   rmSync(join(output, file), { force: true });
// }

// // The standalone server serves these paths relative to its own directory.
// for (const path of ['.next/static', 'public']) {
//   if (existsSync(path)) cpSync(path, join(output, path), { recursive: true });
// }
