// Dùng: node --env-file=.env set-webhook.js https://ten-app.onrender.com
const base = process.argv[2];
if (!base) throw new Error("Thiếu URL. Ví dụ: node --env-file=.env set-webhook.js https://ten-app.onrender.com");
const { ZALO_BOT_TOKEN, ZALO_WEBHOOK_SECRET = "" } = process.env;

fetch(`https://bot-api.zaloplatforms.com/bot${ZALO_BOT_TOKEN}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: `${base.replace(/\/$/, "")}/zalo`, secret_token: ZALO_WEBHOOK_SECRET }),
})
  .then((r) => r.json())
  .then((d) => console.log(d));
