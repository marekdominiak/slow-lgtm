#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const extDir = path.join(root, 'extension');
const distDir = path.join(root, 'dist');
const manifestPath = path.join(extDir, 'manifest.json');

const baseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const version = baseManifest.version;

function copyRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function createZip(sourceDir, outZipPath) {
  if (fs.existsSync(outZipPath)) fs.unlinkSync(outZipPath);
  execFileSync('zip', ['-r', '-q', '-X', outZipPath, '.'], { cwd: sourceDir });
}

function buildTarget({ name, mutateManifest, alsoXpi = false }) {
  const stageDir = path.join(distDir, `_stage_${name}`);
  fs.rmSync(stageDir, { recursive: true, force: true });
  copyRecursive(extDir, stageDir);

  const manifest = JSON.parse(JSON.stringify(baseManifest));
  mutateManifest(manifest);
  fs.writeFileSync(path.join(stageDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const zipName = `slow-lgtm-${name}-v${version}.zip`;
  const zipPath = path.join(distDir, zipName);
  createZip(stageDir, zipPath);

  const outputs = [zipPath];
  if (alsoXpi) {
    const xpiName = `slow-lgtm-${name}-v${version}.xpi`;
    const xpiPath = path.join(distDir, xpiName);
    fs.copyFileSync(zipPath, xpiPath);
    outputs.push(xpiPath);
  }

  fs.rmSync(stageDir, { recursive: true, force: true });
  return outputs;
}

fs.mkdirSync(distDir, { recursive: true });

// Chrome / Edge / Brave / Arc: strip Gecko-specific key for zero manifest warnings
const chromeFiles = buildTarget({
  name: 'chrome',
  mutateManifest(m) {
    delete m.browser_specific_settings;
  }
});

// Firefox 121+: keep gecko ID and include background.scripts fallback alongside service_worker
const firefoxFiles = buildTarget({
  name: 'firefox',
  alsoXpi: true,
  mutateManifest(m) {
    m.background = {
      service_worker: 'src/background.js',
      scripts: ['src/background.js']
    };
  }
});

const allArtifacts = [...chromeFiles, ...firefoxFiles];
const checksumLines = allArtifacts.map((filePath) => `${sha256File(filePath)}  ${path.basename(filePath)}`);
const sumsPath = path.join(distDir, 'SHA256SUMS.txt');
fs.writeFileSync(sumsPath, checksumLines.join('\n') + '\n');

console.log(`Built Slow LGTM v${version} packages in dist/:`);
for (const filePath of [...allArtifacts, sumsPath]) {
  const sizeKb = (fs.statSync(filePath).size / 1024).toFixed(1);
  console.log(`  - ${path.basename(filePath)} (${sizeKb} KB)`);
}
