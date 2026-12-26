const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const releaseDir = path.join(projectRoot, 'release');
const stageOutDir = path.join(os.tmpdir(), `captura_dist_stage_${Date.now()}`);

function copyDirClean(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.toLowerCase() === 'desktop.ini') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirClean(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

try {
  fs.mkdirSync(stageOutDir, { recursive: true });

  const builderCli = path.join(
    projectRoot,
    'node_modules',
    'electron-builder',
    'cli.js'
  );

  console.log('[dist-win] Building Windows NSIS & Portable packages on local SSD:', stageOutDir);
  execFileSync(
    process.execPath,
    [
      builderCli,
      '--win',
      `--config.directories.output=${stageOutDir}`,
    ],
    {
      cwd: projectRoot,
      stdio: 'inherit',
    }
  );

  fs.mkdirSync(releaseDir, { recursive: true });

  // Copy final installer, portable exe, blockmap, yml, and win-unpacked cleanly into release/
  for (const entry of fs.readdirSync(stageOutDir, { withFileTypes: true })) {
    if (entry.name.toLowerCase() === 'desktop.ini') continue;
    const srcPath = path.join(stageOutDir, entry.name);
    const dstPath = path.join(releaseDir, entry.name);

    if (entry.isDirectory()) {
      if (fs.existsSync(dstPath)) {
        fs.rmSync(dstPath, { recursive: true, force: true });
      }
      copyDirClean(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }

  console.log('[dist-win] Packages successfully written to:', releaseDir);
} finally {
  if (fs.existsSync(stageOutDir)) {
    try {
      fs.rmSync(stageOutDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}
