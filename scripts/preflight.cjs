// Keep this script parseable by older Node releases that cannot load the app.
'use strict';
const fs = require('fs');
const path = require('path');

function supported(version) {
  const parts = version.split('.').map(Number);
  return parts[0] > 22 || (parts[0] === 22 && parts[1] >= 16);
}

if (require.main === module) {
  if (!supported(process.versions.node)) {
    console.error('当前 Node.js ' + process.version + ' 版本过低。请先安装 22.16 或更新的 LTS 版本。\nhttps://nodejs.org/');
    process.exit(1);
  }
  const root = path.resolve(__dirname, '..');
  const required = ['server.mjs','lib/agy.mjs','public/index.html','vendor/ccfp/iq.mjs',
    'vendor/dubias/index.mjs','vendor/dubias/shared_detector.bin','vendor/dubias/unified_bank.json'];
  for (const file of required) {
    if (!fs.existsSync(path.join(root, file))) {
      console.error('缺少 ' + file + '。请下载并解压完整的项目目录。');
      process.exit(1);
    }
  }
  try {
    const data = path.join(root, 'data');
    fs.accessSync(fs.existsSync(data) ? data : root, fs.constants.W_OK);
  } catch {
    console.error('无法保存历史记录。请将项目解压到你有写入权限的文件夹。');
    process.exit(1);
  }
}
module.exports = {supported};
