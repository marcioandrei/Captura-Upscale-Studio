const path = require('path');
const fs = require('fs');
const os = require('os');
const { rcedit } = require('rcedit');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(__dirname, '..', 'build', 'icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  // Run rcedit on local NTFS temp dir so it works reliably when workspace is on Google Drive (Z:)
  const tmpExe = path.join(os.tmpdir(), `captura-rcedit-${Date.now()}.exe`);
  const tmpIcon = path.join(os.tmpdir(), `captura-icon-${Date.now()}.ico`);
  try {
    fs.copyFileSync(exePath, tmpExe);
    fs.copyFileSync(iconPath, tmpIcon);

    await rcedit(tmpExe, {
      icon: tmpIcon,
      'version-string': {
        ProductName: 'Captura & Upscale Studio',
        FileDescription: 'Captura de Tela, Upscaling IA e PDF com OCR',
        CompanyName: 'Márcio Guimarães',
        LegalCopyright: '© 2026 Márcio Guimarães. Todos os direitos reservados.',
        OriginalFilename: 'CapturaUpscaleStudio.exe',
      },
    });

    fs.copyFileSync(tmpExe, exePath);
    console.log('Embedded custom icon into:', exePath);
  } finally {
    if (fs.existsSync(tmpExe)) fs.unlinkSync(tmpExe);
    if (fs.existsSync(tmpIcon)) fs.unlinkSync(tmpIcon);
  }
};
