const fs = require("fs");
const path = require("path");
const pkg = require("./package.json");

const depName = "@mostakim-fca/v2";
const login = require(depName);

const accounts = require("./handlers/accounts");
const groups = require("./handlers/groups");

console.log("===== BOT-ADD =====");
console.log("المكتبة المستخدمة:", depName);

const ADMIN_FILE = path.join(__dirname, "data/admins.json");
const ACCOUNTS_FILE = path.join(__dirname, "data/accounts.json");
const APPSTATE_FILE = path.join(__dirname, "appstate.json");

if (!fs.existsSync(APPSTATE_FILE)) {
  console.log("ملف الكوكيز غير موجود");
  process.exit(1);
}

let appState;
try {
  const raw = JSON.parse(fs.readFileSync(APPSTATE_FILE, "utf8"));
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("ملف الكوكيز يجب أن يكون مصفوفة JSON غير فارغة");
  }
  appState = raw.map(item => ({
    ...item,
    key: item.key || item.name,
    val: item.val !== undefined ? item.val : item.value,
    domain: item.domain || ".facebook.com",
    path: item.path || "/"
  }));
} catch (err) {
  console.log("خطأ في ملف الكوكيز:", err.message);
  process.exit(1);
}

function getAdmins() {
  try {
    const list = JSON.parse(fs.readFileSync(ADMIN_FILE, "utf8"));
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

function getSavedAccounts() {
  try {
    const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf8"));
    if (!Array.isArray(raw.accounts)) return [];
    return raw.accounts.map(String).filter(id => /^\d+$/.test(id));
  } catch {
    return [];
  }
}

function pickRandomAccount(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function randomDelayMs(minMs = 1, maxMs = 4) {
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
}

console.log("جاري تسجيل الدخول عبر الكوكيز...");

login({ appState }, (err, api) => {
  if (err) {
    console.log("فشل تسجيل الدخول:", err);
    return;
  }

  console.log("تم تسجيل الدخول بنجاح");
  console.log("BOT-ADD متصل الآن");
  console.log("دعم addUserToGroup:", typeof api.addUserToGroup === "function" ? "متاح ✓" : "غير متاح ✗");

  api.setOptions({ listenEvents: true });

  api.listenMqtt((error, event) => {
    if (error) {
      console.log("خطأ استقبال الأحداث:", error);
      return;
    }

    if (!event || !event.threadID) return;

    if (event.type === "event") {
      if (
        event.logMessageType === "log:unsubscribe" &&
        groups.isEnabled(event.threadID)
      ) {
        const leftID = event.logMessageData?.leftParticipantFbId;
        const pool = getSavedAccounts();
        const chosenID = pickRandomAccount(pool);
        const delay = Math.floor(Math.random() * 10) + 1; // 1ms إلى 10ms

        if (!chosenID) {
          api.sendMessage(
            "تم تسجيل مغادرة عضو، لكن لا توجد معرفات محفوظة. أضف معرفاً بالأمر: a ID",
            event.threadID
          );
          return;
        }

        setTimeout(() => {
          if (typeof api.addUserToGroup !== "function") {
            api.sendMessage("دالة addUserToGroup غير متوفرة في هذه النسخة.", event.threadID);
            return;
          }

          api.addUserToGroup(chosenID, event.threadID, addErr => {
            if (addErr) {
              console.log("خطأ إضافة المعرف:", chosenID, addErr);
              // تم إيقاف رسالة فشل الإضافة
              return;
            }

            // تم إيقاف رسالة نجاح الإضافة
          });
        }, delay);
      }

      return;
    }

    const isMessage = event.type === "message";
      if (!isMessage) return;

    const text = String(event.body || "").trim();
    if (!text) return;

    const senderID = String(event.senderID);
      const isGroup = Boolean(event.isGroup);

      // التحقق من الأدمن عند استخدام أوامر addition التفاعلية
      const adminsList = (() => {
        try { return getAdmins(); } catch { return []; }
      })();
      const isAdmin = adminsList.includes(senderID);

      if (!global.__additionSessions) global.__additionSessions = new Map();
      const sessions = global.__additionSessions;

      if (isAdmin && text.toLowerCase() === "addition") {
        sessions.set(senderID, { step: "menu", threadID: event.threadID });
        api.sendMessage(
          "اختر طريقة التشغيل:\n1 - تشغيل في الغروب الحالي\n2 - تشغيل في غروب موجود فيه حساب البوت",
          event.threadID
        );
        return;
      }

      if (isAdmin && sessions.has(senderID)) {
        const session = sessions.get(senderID);

        if (session.step === "menu") {
          if (text === "1") {
            if (!isGroup) {
              api.sendMessage("أرسل هذا الخيار داخل الغروب المطلوب أو اختر 2.", event.threadID);
              return;
            }
            const reply = msg => api.sendMessage(msg, event.threadID);
            if (typeof groups.enable === "function") {
              groups.enable(event.threadID);
              reply("تم تشغيل البوت في الغروب الحالي بنجاح ✓");
            } else {
              // استخدام دالة التفعيل الموجودة في handlers/groups.js
              groups.handle("on", event.threadID, senderID, adminsList, reply);
            }
            sessions.delete(senderID);
            return;
          }

          if (text === "2") {
            if (typeof api.getThreadList !== "function") {
              api.sendMessage("دالة جلب الغروبات (getThreadList) غير متوفرة في هذه النسخة.", event.threadID);
              sessions.delete(senderID);
              return;
            }
            api.getThreadList(20, null, ["INBOX"], (err, list) => {
              if (err || !Array.isArray(list)) {
                api.sendMessage("تعذر جلب قائمة الغروبات حالياً.", event.threadID);
                sessions.delete(senderID);
                return;
              }
              const groupThreads = list.filter(t => t && t.isGroup);
              if (!groupThreads.length) {
                api.sendMessage("لا توجد غروبات متاحة في حساب البوت.", event.threadID);
                sessions.delete(senderID);
                return;
              }
              sessions.set(senderID, { step: "pick_group", groups: groupThreads });
              const lines = groupThreads.map((g, i) => `${i + 1} - ${g.name || "بدون اسم"} (${g.threadID})`);
              api.sendMessage("أرسل رقم الغروب لتفعيله:\n" + lines.join("\n"), event.threadID);
            });
            return;
          }
        }

        if (session.step === "pick_group") {
          const idx = parseInt(text, 10) - 1;
          if (!Number.isNaN(idx) && session.groups && session.groups[idx]) {
            const target = session.groups[idx];
            const reply = msg => api.sendMessage(msg, event.threadID);
            if (typeof groups.enable === "function") {
              groups.enable(target.threadID);
              reply(`تم تشغيل البوت في الغروب: ${target.name || target.threadID} ✓`);
            } else {
              groups.handle("on", target.threadID, senderID, adminsList, reply);
            }
            sessions.delete(senderID);
            return;
          }
        }
      }

      if (!isGroup) return;

    try {
      const admins = getAdmins();
      const reply = message => api.sendMessage(message, event.threadID);

      if (groups.handle(text, event.threadID, senderID, admins, reply)) {
        return;
      }

      accounts.handle(text, senderID, admins, reply);
    } catch (err) {
      console.log("خطأ الأمر:", err.message);
    }
  });
});
