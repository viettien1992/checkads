require('dotenv').config();

module.exports = {
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    
    // Các config khác
    TIMEOUT: 25000,
    WHITE_THRESHOLD: 0.80,
    MIN_AREA_PX: 100,
    OUT_IMG_DIR: "screens",
    OUT_REPORT_DIR: "reports",
    TZ: "Asia/Ho_Chi_Minh"
};