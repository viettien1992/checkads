const { testBot } = require('./telegram-bot');

console.log('Starting bot test...');

async function runTest() {
    try {
        await testBot();
        console.log('Bot test completed successfully');
    } catch (error) {
        console.error('Bot test failed:', error);
        process.exit(1);
    }
}

runTest();