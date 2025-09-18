# Check_Site - He thong kiem tra vi tri quang cao

Tai lieu tieng Viet mo ta chi tiet du an kiem tra vi tri quang cao tren cac trang tin dien tu.

## Muc tieu
- Tu dong kiem tra cac "zone" (vi tri) tren trang web de phat hien vung trong / mat quang cao.
- Chup anh man hinh cho tung zone va luu bao cao JSON.
- Gui canh bao Telegram khi gap loi (FAIL) hoac khi trang khong tai duoc.
- Cung cap trang quan tri `manage-zones.html` de cau hinh site va zone.

## Kien truc & cong nghe
- Node.js (>= 18)
- Puppeteer (Chromium) dieu khien trinh duyet headless
- Sharp xu ly anh (tinh ti le pixel trang)
- Express phuc vu UI va API quan tri
- node-cron lap lich chay (mac dinh moi gio)
- node-telegram-bot-api gui canh bao Telegram
- dotenv tai bien moi truong tu `.env`

## Cau truc thu muc chinh
- `admin-server.js` &mdash; server Express phuc vu `public/` va cac API (`/api/zones`, `/api/report`, ...)
- `check-ads.js` &mdash; bot chinh: doc `zones.json`, load site, scroll, chup anh, phan tich, luu bao cao va gui Telegram
- `telegram-bot.js` &mdash; wrapper gui thong bao Telegram (doc token/ID tu `.env`)
- `zones.json` &mdash; cau hinh site + danh sach zones (moi zone: name + selector)
- `public/` &mdash; trang tinh: dashboard va giao dien quan ly zones
- `screens/YYYYMMDD/` &mdash; chua anh chup man hinh
- `reports/YYYYMMDD/` &mdash; chua file bao cao JSON theo site

## Dinh dang `zones.json`
`zones.json` la mang site, moi site la object:
- `name` (string) &mdash; ten hien thi
- `url` (string) &mdash; duong dan site
- `viewport` (object) &mdash; `{ width, height }`
- `zones` (array) &mdash; danh sach zone, moi zone `{ name, selector }`

Vi du:

```json
[
  {
    "name": "cafef",
    "url": "https://cafef.vn/",
    "viewport": { "width": 1920, "height": 1080 },
    "zones": [ { "name": "zone-Top", "selector": "#zone-96" } ]
  }
]
```

## Dinh dang bao cao (`reports/YYYYMMDD/<site>.json`)
Bao cao la object:
- `url`: trang duoc kiem tra
- `runAt`: thoi diem chay
- `summary`: `{ PASS, WARN, FAIL }`
- `items`: danh sach `{ ts, zone, selector, status, reason, area, white, evidence: { screenshot } }`

## Bien moi truong (`.env`)
Tao file `.env` o thu muc goc voi noi dung:

```
TELEGRAM_BOT_TOKEN=123:abc
TELEGRAM_CHAT_ID=0123456
```

## Cach chay
1. Cai dependency (neu chua):
   ```powershell
   npm install
   ```
2. Chay server quan tri (Express):
   ```powershell
   node admin-server.js
   # truy cap http://localhost:3030/manage-zones.html
   ```
3. Chay bot kiem tra (tren thuc te):
   ```powershell
   node check-ads.js
   ```

Bot se tu lap lich chay moi gio (node-cron). Muon dung thi dung tien trinh Node.

## Hanh vi kiem tra (chi tiet)
- Moi site duoc load voi viewport co dinh (mac dinh 1920x1080).
- Cho `document.readyState === 'complete'` toi da 30s; neu khong dat thi gui canh bao `SITE_LOAD_ERROR` va bo qua site.
- Truoc khi chup tung zone:
  - Scroll zone vao giua viewport (`element.scrollIntoView({block:'center'})`).
  - Cho toi da 10s (hoac it hon tuy thoi gian con lai) cho quang cao render.
  - Neu tong thoi gian cho cho site vuot 30s thi bo qua cac zone con lai.
- Anh chup dung bounding box cua element (khong them margin), luu vao `screens/YYYYMMDD/<date>_<site>_<zone>.png`.
- Anh duoc phan tich bang `sharp`: tinh ti le pixel "trang" (grayscale >= 245). Neu trang >= 80% => `FAIL`.

## API quan tri
- `GET /api/zones` — tra ve `zones.json`
- `POST /api/zones` — nhan body la array va ghi lai `zones.json`
- `GET /api/dates` — danh sach thu muc bao cao (YYYYMMDD)
- `GET /api/sites?date=YYYYMMDD` — danh sach site (file .json) trong ngay
- `GET /api/report?date=YYYYMMDD&site=<site>` — tra ve bao cao site
- `GET /api/sites-range?from=YYYYMMDD&to=YYYYMMDD` — list site trong khoang ngay
- `GET /api/report-range?from=&to=&site=` — bao cao tong hop trong khoang ngay

## Debug & luu y
- Neu gap nhieu `Waiting for selector ... failed`: kiem tra selector trong `zones.json` co khop layout moi.
- Neu bot bao `SITE_LOAD_ERROR`: thu mo site thu cong de xem redirect / popup / chan bot.
- Kiem tra thu muc `screens/YYYYMMDD` de xem anh chup.
- Kiem tra `reports/YYYYMMDD/<site>.json` de xem chi tiet loi.

## Goi y cai tien
- Them tinh nang preview selector trong `manage-zones.html` (iframe, highlight vung).
- Ho tro luu tung site rieng thay vi ghi ca mang (an toan khi nhieu nguoi chinh sua).
- Nang cap luat phan tich anh (OCR, so sanh template, phat hien placeholder).

## Lenh thuong dung
```powershell
# chay server
node admin-server.js

# chay bot
node check-ads.js

# kiem tra syntax file JS
node --check check-ads.js
```

---

Neu can tai lieu bo sung (vi du: huong dan deploy, cau hinh cron nang cao, format bao cao chi tiet) hay tao issue hoac lien he de cap nhat them.
