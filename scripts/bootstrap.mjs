/** Creates local environment files from the examples. Existing files are left untouched. */
import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';

const files = [
  ['apps/web/.env.example', 'apps/web/.env.local'],
  ['apps/api/.env.example', 'apps/api/.env'],
  ['apps/mcp/.env.example', 'apps/mcp/.env'],
];

const root = new URL('../', import.meta.url);

for (const [source, target] of files) {
  try {
    await copyFile(new URL(source, root), new URL(target, root), constants.COPYFILE_EXCL);
    console.log(`created  ${target}`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`kept     ${target}`);
  }
}
