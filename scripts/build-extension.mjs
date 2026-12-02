// Builds the Edge extension from the toolkit bundle: dist-extension/ (unpacked, for testing via
// edge://extensions → Load unpacked) and release/odido-itsm-toolkit-extension-<version>.zip (for IT / Edge Add-ons).
// Run `npm run build` first. Neither folder is published on the website.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const bundle = join(root, 'dist', 'toolkit', 'toolkit.latest.js');
if (!existsSync(bundle)) throw new Error('dist/toolkit/toolkit.latest.js missing — run npm run build first');

const out = join(root, 'dist-extension');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'icons'), { recursive: true });

const manifest = JSON.parse(readFileSync(join(root, 'extension', 'manifest.json'), 'utf8'));
manifest.version = pkg.version;
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
copyFileSync(join(root, 'extension', 'background.js'), join(out, 'background.js'));
copyFileSync(bundle, join(out, 'toolkit.js'));
for (const f of readdirSync(join(root, 'extension', 'icons'))) copyFileSync(join(root, 'extension', 'icons', f), join(out, 'icons', f));

mkdirSync(join(root, 'release'), { recursive: true });
const zip = join(root, 'release', `odido-itsm-toolkit-extension-${pkg.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-qrX', zip, '.'], { cwd: out });
console.log(`✓ extension ${pkg.version} → dist-extension/ and ${zip.replace(root + '/', '')}`);
