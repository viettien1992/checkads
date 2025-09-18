// Node 18+
// npm i puppeteer sharp node-cron
const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");
const sharp = require("sharp");
const cron = require("node-cron");
const { sendErrorAlert } = require('./telegram-bot');

// ---- config
const CONFIG = JSON.parse(fs.readFileSync("./zones.json", "utf8"));
const TIMEOUT = 60000;
const PAGE_LOAD_TIMEOUT = 90000;
const SITE_LOAD_WAIT = 30000; // wait up to 30s for document ready
const WAIT_FOR_AD_RENDER = 15000;
const OUT_IMG_DIR = "screens";
const OUT_REPORT_DIR = "reports";

// Cấu hình màn hình cố định 1920x1080
const VIEWPORT = {
    width: 1920,
    height: 1080
};

// Helper functions
function siteKey(url) {
    return new URL(url).hostname.replace(/\./g, '_');
}

function todayImgDir(base) {
    const dateStr = new Date().toISOString().slice(0,10).replace(/-/g,'')
    const dir = path.join(base, dateStr);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return { dir, dateStr };
}

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function saveReport(site, items) {
    try {
        const dateStr = new Date().toISOString().slice(0,10).replace(/-/g,'');
        const reportDir = path.join(OUT_REPORT_DIR, dateStr);
        if (!fs.existsSync(reportDir)) {
            fs.mkdirSync(reportDir, { recursive: true });
        }

        // Build summary counts
        const summary = { PASS: 0, WARN: 0, FAIL: 0 };
        const itemsWithTs = items.map(it => ({ ts: new Date().toISOString(), ...it }));
        itemsWithTs.forEach(i => { if (i.status && summary[i.status] != null) summary[i.status]++; });

        const reportFile = path.join(reportDir, `${siteKey(site.url)}.json`);
        const report = {
            url: site.url,
            runAt: new Date().toISOString(),
            summary,
            items: itemsWithTs
        };

        fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    } catch (error) {
        console.error('Error saving report:', error);
    }
}

// Analyze image: compute white pixel percentage and return area info
async function analyzeImage(imgPath) {
    try {
        // load and resize for speed
        const resizeW = 200;
        const image = sharp(imgPath).ensureAlpha().resize(resizeW, null, { withoutEnlargement: true });
        const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });

        const channels = info.channels; // likely 4 (rgba)
        const pixelCount = info.width * info.height;
        let whiteCount = 0;

        for (let i = 0; i < data.length; i += channels) {
            // convert RGB to grayscale lightness
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const gray = 0.299 * r + 0.587 * g + 0.114 * b;
            if (gray >= 245) whiteCount++;
        }

        const whitePercentage = pixelCount ? (whiteCount / pixelCount) : 0;

        return { whitePercentage, pixels: pixelCount };
    } catch (e) {
        console.error('analyzeImage error', e.message);
        return { whitePercentage: 0, pixels: 0 };
    }
}

function determineStatus(stats) {
    // simple rules: white > 0.80 => FAIL; else PASS
    if (!stats) return 'WARN';
    if (stats.whitePercentage >= 0.80) return 'FAIL';
    return 'PASS';
}

function determineReason(stats) {
    if (!stats) return 'UNKNOWN';
    if (stats.whitePercentage >= 0.80) return 'WHITE_OVER_80_PERCENT';
    return null;
}

async function checkSite(site) {
    console.log(`\nChecking ${site.url}`);
    let browser = null;

    try {
        browser = await puppeteer.launch({
            headless: "new",
            defaultViewport: VIEWPORT, // Sử dụng viewport cố định
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                `--window-size=${VIEWPORT.width},${VIEWPORT.height}`, // Set window size
                '--start-maximized'
            ]
        });

        const page = await browser.newPage();
        // Set viewport cố định cho page
        await page.setViewport(VIEWPORT);

        // Đảm bảo cửa sổ browser đúng kích thước
        const session = await page.target().createCDPSession();
        await session.send('Emulation.setDeviceMetricsOverride', {
            width: VIEWPORT.width,
            height: VIEWPORT.height,
            deviceScaleFactor: 1,
            mobile: false
        });

        // Block resources không cần thiết
        await page.setRequestInterception(true);
        page.on('request', request => {
            const type = request.resourceType();
            if(['image', 'media', 'font'].includes(type)) {
                request.abort();
            } else {
                request.continue();
            }
        });

        // Load page and wait up to SITE_LOAD_WAIT for document ready
        try {
            await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });

            // wait for document ready (complete) up to SITE_LOAD_WAIT
            await Promise.race([
                page.waitForFunction(() => document.readyState === 'complete', { timeout: SITE_LOAD_WAIT }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Site load timeout')), SITE_LOAD_WAIT))
            ]);

            // Verify viewport size
            const actualSize = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
            if (actualSize.width !== VIEWPORT.width || actualSize.height !== VIEWPORT.height) {
                console.warn(`Warning: Viewport size mismatch. Expected: ${VIEWPORT.width}x${VIEWPORT.height}, Got: ${actualSize.width}x${actualSize.height}`);
            }

            // Scroll to bottom once to allow lazy load, then back to top
            await page.evaluate(async () => {
                const sleep = (ms) => new Promise(r => setTimeout(r, ms));
                window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                await sleep(2000);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });

            await sleep(2000);

        } catch (error) {
            console.error(`Failed to load site ${site.url}:`, error.message || error);
            await sendErrorAlert({
                url: site.url,
                zoneName: 'SITE_LOAD_ERROR',
                reason: `Site không load được trong ${SITE_LOAD_WAIT/1000}s: ${error.message || error}`,
                screenshot: null,
                timestamp: new Date().toISOString()
            });
            return;
        }

        // Check zones with per-site max wait
        const results = [];
        const siteStart = Date.now();
        const SITE_MAX_WAIT = 30000; // cap total wait per site
        for (const zone of site.zones) {
            // if we've exceeded site max wait, stop checking further zones
            if (Date.now() - siteStart >= SITE_MAX_WAIT) {
                console.log(`Site max wait ${SITE_MAX_WAIT}ms exceeded, skipping remaining zones for ${site.url}`);
                results.push({ zone: '(skipped)', selector: '', status: 'WARN', reason: 'SITE_MAX_WAIT_EXCEEDED', area: 0, white: 0, evidence: { screenshot: null } });
                break;
            }
            try {
                console.log(`Checking zone: ${zone.name}`);

                // allow up to WAIT_FOR_AD_RENDER per zone (default 10s), but do not exceed remaining site time
                const remaining = Math.max(0, SITE_MAX_WAIT - (Date.now() - siteStart));
                const zoneWait = Math.min(WAIT_FOR_AD_RENDER, remaining, 10000);

                const shot = await scrollToZoneAndScreenshot(page, zone, site.url, { waitForAdMs: zoneWait, siteRemainingMs: remaining });
                if (shot.error) throw shot.error;

                // analyze
                const stats = await analyzeImage(shot.screenshot);
                const status = determineStatus(stats);
                const reason = determineReason(stats);
                const area = Math.round((shot.box?.width || 0) * (shot.box?.height || 0));

                results.push({
                    zone: zone.name,
                    selector: zone.selector,
                    status: status,
                    reason: reason,
                    area: area,
                    white: stats.whitePercentage,
                    evidence: { screenshot: shot.screenshot }
                });

            } catch (error) {
                console.error(`Error checking zone ${zone.name}:`, error);
                results.push({
                    zone: zone.name,
                    selector: zone.selector,
                    status: 'FAIL',
                    reason: `Check failed: ${error.message}`,
                    area: 0,
                    white: 0,
                    evidence: { screenshot: null }
                });
            }
        }

    // Save report and send notification
        await saveReport(site, results);
        
        const failedZones = results.filter(r => r.status === 'FAIL');
        if (failedZones.length > 0) {
            await sendErrorAlert({
                url: site.url,
                zoneName: `${failedZones.length} zone${failedZones.length > 1 ? 's' : ''} failed`,
                reason: failedZones.map(z => `${z.zone}: ${z.reason}`).join('\n'),
                screenshot: failedZones[0].screenshot,
                timestamp: new Date().toISOString()
            });
        }

    } catch (error) {
        console.error(`Unexpected error while checking site ${site.url}:`, error);
        try {
            await sendErrorAlert({
                url: site.url,
                zoneName: 'SITE_ERROR',
                reason: error.message || String(error),
                screenshot: null,
                timestamp: new Date().toISOString()
            });
        } catch (e) {
            console.error('Failed to send SITE_ERROR alert:', e);
        }
    } finally {
        if (browser) {
            try { await browser.close(); } catch(e){ console.error('Error closing browser after site error', e); }
        }
    }
}

// Thay thế hoặc gọi từ checkZone(...)
async function scrollToZoneAndScreenshot(page, zone, siteUrl, opts = {}) {
    const VIEWPORT = { width: 1920, height: 1080 };
    const DEFAULT_ZONE_WAIT = 10000; // 10s
    const maxZoneWait = Math.min(opts.waitForAdMs || DEFAULT_ZONE_WAIT, DEFAULT_ZONE_WAIT);
    const siteRemainingMs = typeof opts.siteRemainingMs === 'number' ? opts.siteRemainingMs : 30000;

    // đảm bảo viewport đúng
    await page.setViewport(VIEWPORT);
    try {
        // if no time left for site, return early
        if (siteRemainingMs <= 0) return { error: new Error('No remaining time for site') };

        // đợi selector xuất hiện (timeout tùy cấu hình)
        const elHandle = await page.waitForSelector(zone.selector, { timeout: Math.min(20000, siteRemainingMs), visible: true });
        if (!elHandle) throw new Error('Zone element not found');

            // Scroll element into center of viewport and wait for it to be visible
            await page.evaluate((sel) => {
                const el = document.querySelector(sel);
                if (!el) return;
                el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
            }, zone.selector);

            // give the page a moment for layout to settle
            await sleep(300);

        // adaptive wait: wait up to maxZoneWait but not more than siteRemainingMs
        const waitMs = Math.min(maxZoneWait, siteRemainingMs);
        const start = Date.now();
        // wait in short intervals so we can bail early if needed
        let waited = 0;
        while (waited < waitMs) {
            await sleep(500);
            waited = Date.now() - start;
        }

        // lấy bounding box và sửa cho an toàn trong viewport
        // compute bounding box after scroll and ensure element is within viewport
        const box = await elHandle.boundingBox();
        if (!box || box.width === 0 || box.height === 0) {
            throw new Error('Invalid zone bounding box');
        }

        // chỉnh clip để không vượt viewport
        const clip = {
            x: Math.max(0, Math.round(box.x)),
            y: Math.max(0, Math.round(box.y)),
            width: Math.min(VIEWPORT.width - Math.max(0, Math.round(box.x)), Math.round(box.width)),
            height: Math.min(VIEWPORT.height - Math.max(0, Math.round(box.y)), Math.round(box.height))
        };

        if (clip.width <= 0 || clip.height <= 0) {
            throw new Error('Clip is empty after adjustment');
        }

        // chuẩn bị đường dẫn lưu ảnh
        const { dir: imgDir, dateStr } = todayImgDir(OUT_IMG_DIR); // dùng helper bạn có
        const safeName = (zone.name || 'zone').replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_\-]/g, '');
        const filename = `${dateStr}_${siteKey(siteUrl)}_${safeName}.png`;
        const outPath = path.join(imgDir, filename);

        // chụp ảnh vùng clip
        await page.screenshot({ path: outPath, clip });

        // trả về đường dẫn ảnh và box để phân tích
        return { screenshot: outPath, box, clip };
    } catch (err) {
        console.error(`scrollToZoneAndScreenshot error for ${zone.name}:`, err.message || err);
        return { error: err };
    }
}

// Check sites sequentially
async function checkAllSites() {
    console.log("Starting site checks...");
    for (const site of CONFIG) {
        await checkSite(site);
        await sleep(30000); // Đợi 30s giữa các site
    }
}

// Run first check
checkAllSites();

// Schedule hourly checks
cron.schedule("0 * * * *", () => {
    console.log("\nStarting scheduled check...");
    checkAllSites();
}, {
    timezone: "Asia/Ho_Chi_Minh"
});

console.log("Service running, waiting for scheduled checks...");

