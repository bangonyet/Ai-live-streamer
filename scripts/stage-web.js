const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const webDir = path.join(root, 'www');
const cliEntry = require.resolve('@capacitor/cli');
const cliTemplate = path.resolve(path.dirname(cliEntry), 'util', 'template.js');
const staticFiles = [
  'index.html',
  'avatar-studio.js',
  'niche-edukasi.js',
  'niche-hiburan.js',
  'niche-jualan.js',
  'studio-decor.js',
  'studio-extras.js',
  'manifest.json',
  'privacy.html',
  'terms.html',
  'sw.js',
  'Studio-education.jpg',
  'Studio-hiburan musik.jpeg',
  'studio-jualan.jpeg',
  'logo.jpg',
  'studio-hologram.js',
  'USaMa.mp4'
];

fs.mkdirSync(webDir, { recursive: true });

for (const file of staticFiles) {
  const source = path.join(root, file);
  if (!fs.existsSync(source)) {
    throw new Error(`Missing web asset: ${file}`);
  }
  fs.copyFileSync(source, path.join(webDir, file));
}

const tar = require('tar');
if (!tar.default && tar.extract && fs.existsSync(cliTemplate)) {
  const source = fs.readFileSync(cliTemplate, 'utf8');
  const oldImport = 'const tar_1 = tslib_1.__importDefault(require("tar"));';
  const oldCall = 'await tar_1.default.extract({ file: src, cwd: dir });';
  if (source.includes(oldImport) && source.includes(oldCall)) {
    fs.writeFileSync(cliTemplate, source
      .replace(oldImport, 'const tar_1 = require("tar");')
      .replace(oldCall, 'await tar_1.extract({ file: src, cwd: dir });'));
  } else if (source.includes('tar_1.default.extract')) {
    throw new Error('Unsupported Capacitor CLI tar import; update the compatibility patch.');
  }
}
