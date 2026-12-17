const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "../data/accounts.json");

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(data.accounts) ? data : { accounts: [] };
  } catch {
    return { accounts: [] };
  }
}

function save(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function handle(text, senderID, admins, reply) {
  const args = String(text || "").trim().split(/\s+/);
  const command = (args[0] || "").toLowerCase();

  if (command !== "a") return false;

  if (!admins.includes(String(senderID))) {
    reply("هذا الأمر مخصص للأدمن فقط.");
    return true;
  }

  const data = load();

  if ((args[1] || "").toLowerCase() === "list") {
    if (!data.accounts.length) {
      reply("قائمة المعرفات فارغة.");
      return true;
    }

    reply(
      "المعرفات المحفوظة:\n" +
        data.accounts.map((id, i) => `${i + 1}. ${id}`).join("\n")
    );
    return true;
  }

  if ((args[1] || "").toLowerCase() === "remove") {
    const id = args[2];
    if (!id || !/^\d+$/.test(id)) {
      reply("الاستخدام: a remove ID");
      return true;
    }

    const index = data.accounts.indexOf(id);
    if (index === -1) {
      reply("هذا المعرف غير موجود.");
      return true;
    }

    data.accounts.splice(index, 1);
    save(data);
    reply("تم حذف المعرف: " + id);
    return true;
  }

  const id = args[1];
  if (!id || !/^\d+$/.test(id)) {
    reply("الاستخدام:\na ID\na list\na remove ID");
    return true;
  }

  if (data.accounts.includes(id)) {
    reply("هذا المعرف محفوظ مسبقاً.");
    return true;
  }

  data.accounts.push(id);
  save(data);
  reply(`تم حفظ المعرف بنجاح.\nإجمالي المعرفات: ${data.accounts.length}`);
  return true;
}

module.exports = { handle };
