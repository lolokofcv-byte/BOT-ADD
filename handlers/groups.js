const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "../data/groups.json");

function load() {
  try {
    if (!fs.existsSync(FILE)) {
      fs.writeFileSync(FILE, "{}\n", "utf8");
    }
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function save(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function handle(text, threadID, senderID, admins, reply) {
  const command = String(text || "").trim().toLowerCase();

  if (!["addition", "addition on", "addition off", "addition status"].includes(command)) {
    return false;
  }

  if (!admins.includes(String(senderID))) {
    reply("هذا الأمر مخصص للأدمن فقط.");
    return true;
  }

  const groups = load();
  const id = String(threadID);

  if (command === "addition" || command === "addition on") {
    groups[id] = true;
    save(groups);
    reply("تم تفعيل addition في هذه المجموعة.");
  } else if (command === "addition off") {
    groups[id] = false;
    save(groups);
    reply("تم إيقاف addition في هذه المجموعة.");
  } else {
    reply(groups[id] === true ? "حالة addition: مفعّل." : "حالة addition: متوقف.");
  }

  return true;
}

function isEnabled(threadID) {
  return load()[String(threadID)] === true;
}

module.exports = { handle, isEnabled };
