// GateCat webhook -> Zalo Bot (gửi vào nhóm). Không cần thư viện ngoài (Node >= 18).
const http = require("http");
const crypto = require("crypto");

const {
  PORT = 3000,
  GATECAT_SECRET,        // khoá HMAC trên GateCat
  ZALO_BOT_TOKEN,        // token bot từ Zalo Bot Manager
  ZALO_CHAT_ID,          // chat_id của nhóm (lấy bằng cách @mention bot trong nhóm)
  ZALO_WEBHOOK_SECRET,   // secret_token khi setWebhook (tuỳ chọn)
} = process.env;

const ZALO_API = `https://bot-api.zaloplatforms.com/bot${ZALO_BOT_TOKEN}`;

async function sendZalo(chatId, text) {
  const res = await fetch(`${ZALO_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 2000) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) console.error("Zalo sendMessage lỗi:", res.status, data);
  return data;
}

function verifyGateCat(raw, header) {
  if (!GATECAT_SECRET) return true; // chưa cấu hình thì bỏ qua kiểm tra
  if (!header) return false;
  const got = header.replace(/^(sha256|v1)=/i, "").trim();
  const secret = GATECAT_SECRET.trim();
  // Thử cả 2 kiểu khoá (chuỗi / hex) và 2 kiểu chữ ký (hex / base64)
  for (const key of [secret, Buffer.from(secret, "hex")]) {
    const mac = crypto.createHmac("sha256", key).update(raw);
    const digest = mac.digest();
    if (got.toLowerCase() === digest.toString("hex") || got === digest.toString("base64")) return true;
  }
  console.warn("Chữ ký nhận được:", header, "| độ dài khoá:", secret.length);
  return false;
}

// ===== MẪU TIN NHẮN (sửa ở đây) =====
const ICONS = { info: "📊", success: "✅", warning: "⚠️", warn: "⚠️", error: "🔴", critical: "🚨" };

function formatGateCat(p) {
  const icon = ICONS[String(p.severity || p.type || "").toLowerCase()] || "🔔";
  const lines = [`${icon} ${p.title || "GateCat"}`, ""];
  const body = p.message || p.detail || "";
  for (const part of body.split("|")) if (part.trim()) lines.push(`• ${part.trim()}`);
  if (p.detail && p.detail !== p.message) lines.push("", p.detail);
  const t = new Date(p.createdAt || p.at || Date.now());
  const time = t.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
  lines.push("", `🕒 ${time}`);
  return lines.join("\n");
}

function formatPayload(p) {
  if (typeof p !== "object" || p === null) return String(p);
  if (p.title || p.severity) return formatGateCat(p);
  const main = p.content || p.message || p.text;
  if (typeof main === "string" && Object.keys(p).length <= 2) return main;
  const lines = [];
  const walk = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object") walk(v, key);
      else if (v !== null && v !== "") lines.push(`${key}: ${v}`);
    }
  };
  walk(p, "");
  return "🔔 GateCat\n" + lines.join("\n");
}

// ===== LỆNH TỪ NHÓM ZALO (@bot <lệnh>) =====
// Lưu tin GateCat gần nhất trong RAM (mất khi server khởi động lại).
const startedAt = Date.now();
let lastReport = null;
const recent = [];

function remember(p) {
  if (typeof p !== "object" || !p) return;
  if (/báo cáo|report/i.test(p.title || "")) lastReport = p;
  recent.unshift(p);
  recent.length = Math.min(recent.length, 20);
}

function handleCommand(text, chatId) {
  const t = text.toLowerCase();
  if (/chatid/.test(t)) return `chat_id của cuộc trò chuyện này: ${chatId}`;
  if (/ping/.test(t)) {
    const m = Math.floor((Date.now() - startedAt) / 60000);
    return `🟢 Server đang chạy (${m} phút)`;
  }
  if (/status|trang ?thai|trạng thái|kiem ?tra|kiểm tra/.test(t))
    return lastReport ? formatGateCat(lastReport) : "Chưa nhận được báo cáo nào từ GateCat.";
  if (/lich ?su|lịch sử|history/.test(t)) {
    const items = recent.filter((p) => p !== lastReport && !/báo cáo|report/i.test(p.title || "")).slice(0, 5);
    if (!items.length) return "Chưa có sự kiện nào.";
    return "🗂 5 sự kiện gần nhất\n\n" + items.map((p) => `${ICONS[String(p.severity).toLowerCase()] || "🔔"} ${p.title}\n${p.message || ""}`).join("\n\n");
  }
  if (/help|menu|lenh|lệnh/.test(t))
    return "📋 Lệnh:\n• kiểm tra – báo cáo mới nhất\n• lịch sử – 5 sự kiện gần nhất\n• ping – server còn sống không\n• chatid – lấy mã nhóm\n\n🎮 Trò chơi:\n• tài xỉu\n• tung xu\n• kéo / búa / bao\n• đoán số → rồi đoán 50\n• chọn A hay B\n• bói";
  return handleGame(t, chatId);
}

// ===== TRÒ CHƠI =====
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const word = (t, w) => new RegExp(`(^|\\s)(${w})(\\s|$)`).test(t);
const guessGames = new Map(); // chatId -> { n, tries }

function handleGame(t, chatId) {
  if (/tài xỉu|tai xiu|xúc xắc|xuc xac/.test(t)) {
    const d = [rand(1, 6), rand(1, 6), rand(1, 6)];
    const sum = d[0] + d[1] + d[2];
    const faces = d.map((x) => "⚀⚁⚂⚃⚄⚅"[x - 1]).join(" ");
    const kq = d[0] === d[1] && d[1] === d[2] ? "BỘ BA 🎉" : sum >= 11 ? "TÀI" : "XỈU";
    return `🎲 ${faces}\nTổng ${sum} → ${kq}`;
  }
  if (/tung xu|sấp ngửa|sap ngua/.test(t)) return `🪙 ${pick(["NGỪA", "SẤP"])}`;

  const rps = ["kéo", "búa", "bao"];
  const mine = rps.find((x) => word(t, x));
  if (mine) {
    const bot = pick(rps);
    const icon = { kéo: "✌️", búa: "✊", bao: "✋" };
    const win = { kéo: "bao", búa: "kéo", bao: "búa" };
    const kq = mine === bot ? "Hòa 🤝" : win[mine] === bot ? "Bạn thắng 🎉" : "Bot thắng 😎";
    return `Bạn ${icon[mine]} – Bot ${icon[bot]}\n${kq}`;
  }

  const g = t.match(/(đoán|doan)\s*(số|so)?\s*(\d+)?/);
  if (g) {
    let game = guessGames.get(chatId);
    if (!g[3] || !game) {
      game = { n: rand(1, 100), tries: 0 };
      guessGames.set(chatId, game);
      if (!g[3]) return "🔢 Bot đã nghĩ 1 số từ 1–100. Gõ: @Bot đoán 50";
    }
    const x = Number(g[3]);
    game.tries++;
    if (x === game.n) {
      guessGames.delete(chatId);
      return `🎉 ĐÚNG RỒI! Số ${x} – sau ${game.tries} lần đoán.`;
    }
    return `${x} → ${x < game.n ? "LỚN hơn ⬆️" : "NHỎ hơn ⬇️"} (lần ${game.tries})`;
  }

  const c = t.match(/chọn|chon/) && t.split(/chọn|chon/)[1];
  if (c) {
    const opts = c.split(/\s+hay\s+|\s+hoặc\s+|,/).map((s) => s.trim()).filter(Boolean);
    if (opts.length >= 2) return `🤔 Bot chọn: ${pick(opts)}`;
  }

  if (/bói|boi/.test(t)) {
    return `🔮 ${pick([
      "Sắp có lộc bất ngờ 💰",
      "Hôm nay làm gì cũng thuận ✨",
      "Nên nghỉ ngơi, đừng all-in 😅",
      "Quý nhân xuất hiện trong tuần này 🤝",
      "Coi chừng hao tài, tiêu ít thôi 💸",
      "Tình duyên rực rỡ ❤️",
      "Bot online đủ, số dư tăng 📈",
      "Không có gì đặc biệt, cứ chậm mà chắc 🐢",
    ])}`;
  }
  return null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const reply = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
};

http
  .createServer(async (req, res) => {
    try {
      if (req.method === "GET") return reply(res, 200, { ok: true });
      if (req.method !== "POST") return reply(res, 405, { ok: false });
      const raw = await readBody(req);

      // 1) GateCat gửi sự kiện tới đây
      if (req.url.startsWith("/gatecat")) {
        // GateCat không gửi header chữ ký trong ô Discord, nên cho phép xác thực bằng ?key=... trong link
        const key = new URL(req.url, "http://x").searchParams.get("key");
        const sig = req.headers["x-gatecat-signature"];
        const okKey = GATECAT_SECRET && key === GATECAT_SECRET.trim();
        if (!okKey && !verifyGateCat(raw, sig)) {
          console.warn("Sai khoá/chữ ký GateCat. Body:", raw.toString("utf8").slice(0, 500));
          return reply(res, 401, { ok: false, error: "bad signature" });
        }
        let payload;
        try { payload = JSON.parse(raw.toString("utf8")); } catch { payload = raw.toString("utf8"); }
        console.log("GateCat:", JSON.stringify(payload));
        remember(payload);
        if (!ZALO_CHAT_ID) return reply(res, 500, { ok: false, error: "ZALO_CHAT_ID chưa cấu hình" });
        await sendZalo(ZALO_CHAT_ID, formatPayload(payload));
        return reply(res, 200, { ok: true });
      }

      // 2) Zalo gửi tin nhắn tới bot (dùng để lấy chat_id của nhóm)
      if (req.url.startsWith("/zalo")) {
        if (ZALO_WEBHOOK_SECRET && req.headers["x-bot-api-secret-token"] !== ZALO_WEBHOOK_SECRET)
          return reply(res, 401, { ok: false });
        const update = JSON.parse(raw.toString("utf8") || "{}");
        console.log("Zalo update:", JSON.stringify(update));
        const msg = update.result?.message || update.message;
        const chatId = msg?.chat?.id;
        const answer = chatId && handleCommand(msg.text || "", chatId);
        if (answer) await sendZalo(chatId, answer);
        return reply(res, 200, { ok: true });
      }

      reply(res, 404, { ok: false });
    } catch (e) {
      console.error(e);
      reply(res, 500, { ok: false });
    }
  })
  .listen(PORT, () => console.log(`Đang chạy cổng ${PORT}`));
