# GateCat → Zalo nhóm

## 1. Tạo bot Zalo
1. Trong app Zalo tìm OA **"Zalo Bot Manager"** → *Tạo bot* → lấy **Bot Token**.
2. Mời bot vào nhóm Zalo của bạn (link mời bot trong Zalo Bot Manager).

## 2. Deploy lên Render (miễn phí)
1. Đẩy thư mục này lên GitHub (file `.env` đã được gitignore).
2. render.com → *New* → *Blueprint* → chọn repo (dùng `render.yaml`).
3. Điền biến môi trường: `GATECAT_SECRET`, `ZALO_BOT_TOKEN`, `ZALO_WEBHOOK_SECRET` (chuỗi bất kỳ). `ZALO_CHAT_ID` để trống tạm.
4. Có URL dạng `https://gatecat-zalo-bot.onrender.com`.

## 3. Lấy chat_id của nhóm
```
copy .env.example .env   # điền token + secret
node --env-file=.env set-webhook.js https://gatecat-zalo-bot.onrender.com
```
Trong nhóm Zalo, gõ `@TênBot chatid` → bot trả lời chat_id. Dán vào `ZALO_CHAT_ID` trên Render rồi lưu (Render tự khởi động lại).

## 4. Cấu hình GateCat
Ô webhook nhập: `https://gatecat-zalo-bot.onrender.com/gatecat`

> Gói free của Render ngủ sau 15 phút không có request; tin đầu tiên có thể chậm ~30-50s. Nếu GateCat báo timeout, dùng cron-job.org ping `GET /` mỗi 10 phút, hoặc chuyển sang Railway/VPS.

## Tuỳ chỉnh nội dung tin
Sửa hàm `formatPayload` trong `server.js`. Xem log trên Render (dòng `GateCat: {...}`) để biết cấu trúc JSON thật.
