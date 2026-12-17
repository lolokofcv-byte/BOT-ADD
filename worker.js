const fs = require("fs");
const path = require("path");

const appstateFile = process.argv[2] || process.env.APPSTATE_FILE;
const slotId = process.env.SLOT_ID || "1";

if (!appstateFile || !fs.existsSync(appstateFile)) {
  console.error(`[حساب ${slotId}] ملف الكوكيز غير موجود:`, appstateFile);
  process.exit(1);
}

// توجيه قراءة ./appstate.json في index.js إلى ملف هذه الخانة فقط
const origReadFileSync = fs.readFileSync;
fs.readFileSync = function (filePath, options) {
  if (typeof filePath === "string" && path.basename(filePath) === "appstate.json") {
    return origReadFileSync.call(fs, appstateFile, options);
  }
  return origReadFileSync.call(fs, filePath, options);
};

console.log(`[حساب ${slotId}] جاري التشغيل باستخدام: ${path.basename(appstateFile)}`);
require("./index.js");
