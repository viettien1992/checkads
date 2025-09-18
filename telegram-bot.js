const TelegramBot = require('node-telegram-bot-api');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

// Load environment variables
dotenv.config();

const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, { polling: false });
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

// Log để debug
console.log('Telegram bot initialised. Token configured:', Boolean(process.env.TELEGRAM_BOT_TOKEN), 'Chat ID configured:', Boolean(CHAT_ID));

const sendErrorAlert = async (errorInfo) => {
    try {
        console.log('Sending telegram alert:', errorInfo);
        
        const { url, zoneName, reason, screenshot, timestamp } = errorInfo;
        
        const message = `🚨 Ad Check Error Alert\n\n` +
            `🌐 URL: ${url}\n` +
            `📍 Zone: ${zoneName}\n` +
            `❌ Error: ${reason}\n` +
            `⏰ Time: ${new Date(timestamp).toLocaleString('vi-VN')}`;

        await bot.sendMessage(CHAT_ID, message);

        if (screenshot && fs.existsSync(screenshot)) {
            console.log('Sending screenshot:', screenshot);
            await bot.sendPhoto(CHAT_ID, fs.createReadStream(screenshot));
        }

        console.log('Alert sent successfully');
    } catch (error) {
        console.error('Error sending telegram alert:', error);
    }
};

const testBot = async () => {
    try {
        const message = '✅ Bot is running and connected!\n' +
                       '📅 Time: ' + new Date().toLocaleString('vi-VN');
        await bot.sendMessage(CHAT_ID, message);
        console.log('Test message sent successfully');
    } catch (error) {
        console.error('Error testing bot:', error);
        throw error;
    }
};

// Export các hàm
module.exports = {
    sendErrorAlert,
    testBot
};
