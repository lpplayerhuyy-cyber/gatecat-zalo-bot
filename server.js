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

// Chưa rõ cấu trúc JSON của GateCat nên in mọi trường dạng "khoá: giá trị".
function formatPayload(p) {
  if (typeof p !== "object" || p === null) return String(p);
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
        if (chatId && /chatid|\/id/i.test(msg.text || "")) {
          await sendZalo(chatId, `chat_id của cuộc trò chuyện này: ${chatId}`);
        }
        return reply(res, 200, { ok: true });
      }

      reply(res, 404, { ok: false });
    } catch (e) {
      console.error(e);
      reply(res, 500, { ok: false });
    }
  })
  .listen(PORT, () => console.log(`Đang chạy cổng ${PORT}`));
