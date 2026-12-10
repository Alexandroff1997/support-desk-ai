import { cp } from 'node:fs/promises';

const build = new URL('../.next/', import.meta.url);
const app = new URL('standalone/apps/web/', build);
await Promise.all([
  cp(new URL('static/', build), new URL('.next/static/', app), { recursive: true }),
  cp(new URL('../public/', import.meta.url), new URL('public/', app), { recursive: true }),
]);
await import(new URL('server.js', app).href);
