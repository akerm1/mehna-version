const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

module.exports = async function afterPack(context) {
  const appInfo = context.packager.appInfo;
  const exeName = (appInfo.productFilename || appInfo.productName || 'app') + '.exe';
  const exe = path.join(context.appOutDir, exeName);
  if (!fs.existsSync(exe)) return;

  // Packaged app only: no ELECTRON_RUN_AS_NODE, no --inspect, app code must
  // come from app.asar. Cookie encryption stays at its default (enabling it
  // would make existing on-disk session data unreadable).
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true
  });
  console.log('  after-pack: fuses flipped on ' + exeName);

  const rcedit = path.join(__dirname, 'rcedit-x64.exe');
  if (!fs.existsSync(rcedit)) {
    console.warn('  after-pack: rcedit-x64.exe missing, exe metadata left unchanged');
    return;
  }

  const version = appInfo.version;
  const productName = appInfo.productName || 'Vollar POS';
  const args = [
    exe,
    '--set-version-string', 'ProductName', productName,
    '--set-version-string', 'FileDescription', productName + ' - Caisse pour magasin',
    '--set-version-string', 'CompanyName', appInfo.companyName || 'Vollar',
    '--set-version-string', 'LegalCopyright', appInfo.copyright || 'Vollar',
    '--set-file-version', version,
    '--set-product-version', version
  ];

  const icon = path.join(__dirname, '..', 'build', 'icon.ico');
  if (fs.existsSync(icon)) args.push('--set-icon', icon);

  execFileSync(rcedit, args, { stdio: 'inherit' });
  console.log('  after-pack: patched ' + exeName + ' metadata (v' + version + ')');
};
