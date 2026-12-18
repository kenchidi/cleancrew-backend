'use strict';

const zlib = require('zlib');
const {
    sanitizePriceList,
    sanitizeAutoPriceList,
    PRICE_CATEGORIES
} = require('./pricing');

function parseAmountToken(raw) {
    const cleaned = String(raw || '').replace(/[₦NGNngn,\s]/g, '');
    const n = Number(cleaned);
    return isFinite(n) && n >= 0 ? n : null;
}

function guessLaundryCategory(name) {
    const n = String(name || '').toLowerCase();
    if (/shirt|polo|t-shirt|tee|blouse|top|singlet|jersey/.test(n)) return 'Tops';
    if (/trouser|jean|pant|short|skirt|chino/.test(n)) return 'Bottoms';
    if (/agbada|kaftan|buba|iro|senator|ankara|native|wrapper|gele/.test(n)) return 'Native wear';
    if (/suit|blazer|jacket|coat|tie|tux/.test(n)) return 'Suits & formal';
    if (/dress|gown/.test(n)) return 'Dresses';
    if (/duvet|bedsheet|sheet|blanket|curtain|towel|pillow/.test(n)) return 'Home & bedding';
    return 'Other';
}

function detectLaundryServiceKey(label) {
    const s = String(label || '').toLowerCase();
    if (/wash\s*[&+/\-]?\s*fold|w\s*&\s*f|\bfold\b/.test(s)) return 'wash_fold';
    if (/wash\s*[&+/\-]?\s*iron|w\s*&\s*i|wash\s*only/.test(s)) return 'wash_iron';
    if (/dry\s*clean|\bdc\b/.test(s)) return 'dry_cleaning';
    if (/iron\s*only|press|\biron\b/.test(s)) return 'iron_only';
    if (/commercial|bulk|hotel/.test(s)) return 'commercial_laundry';
    return null;
}

function detectAutoSizeKey(label) {
    const s = String(label || '').toLowerCase();
    if (/sedan|saloon|hatch|car|small/.test(s)) return 'sedan';
    if (/suv|4x4|jeep|crossover/.test(s)) return 'suv';
    if (/truck|pickup|hilux/.test(s)) return 'truck';
    if (/van|bus|minivan|coaster/.test(s)) return 'van_bus';
    if (/bike|keke|motor|tricycle/.test(s)) return 'bike';
    return null;
}

/**
 * Parse pasted text, CSV/TSV, or OCR output into Laundry or Auto price matrix items.
 * Supports:
 * - CSV headers: Item, Wash & Fold, Wash & Iron, Dry Clean, Iron Only
 * - Natural lines: "Shirt - Wash & Iron 1200, Dry Clean 1500, Iron 800"
 * - Simple lines: "Agbada 3500" or "Full Wash: Sedan 4000, SUV 5500"
 */
function parsePriceListText(text, mode = 'laundry') {
    const rawLines = String(text || '')
        .split(/\r?\n/)
        .map((l) => l.replace(/^[•\-*\d.)\s]+(?=[A-Za-z])/, '').trim())
        .filter((l) => l.length >= 2);

    const isAuto = String(mode || '').toLowerCase() === 'auto';
    const out = [];

    // Check if first line looks like a CSV/TSV header (no multi-digit prices on header row)
    let csvCols = null;
    if (rawLines.length >= 2 && /[,|\t]/.test(rawLines[0]) && !/\d{2,}/.test(rawLines[0])) {
        const parts = rawLines[0].split(/[,|\t]/).map((s) => s.trim());
        const mapped = parts.map((p) => (isAuto ? detectAutoSizeKey(p) : detectLaundryServiceKey(p)));
        if (mapped.some(Boolean)) {
            csvCols = mapped;
            rawLines.shift();
        }
    }

    for (const line of rawLines) {
        // Ignore obvious noise/header lines without digits
        if (!/\d/.test(line)) continue;

        if (csvCols && /[,|\t]/.test(line)) {
            const cells = line.split(/[,|\t]/).map((s) => s.trim());
            const name = cells[0];
            if (!name) continue;
            const prices = {};
            for (let i = 1; i < cells.length && i < csvCols.length; i++) {
                const key = csvCols[i];
                const amt = parseAmountToken(cells[i]);
                if (key && amt != null) prices[key] = amt;
            }
            if (Object.keys(prices).length) {
                out.push(isAuto
                    ? { id: 'auto_' + (out.length + 1), name, prices }
                    : { id: 'item_' + (out.length + 1), name, category: guessLaundryCategory(name), prices }
                );
            }
            continue;
        }

        // Split into name and price segment if separator exists (e.g. "Shirt: ..." or "Shirt - ...")
        let namePart = '';
        let restPart = line;
        const sepMatch = line.match(/^([A-Za-z][A-Za-z0-9\s/&'().-]{1,45}?)\s*(?::|-|—|\||=)\s*(.+)$/);
        if (sepMatch && /\d/.test(sepMatch[2])) {
            namePart = sepMatch[1].trim();
            restPart = sepMatch[2].trim();
        } else {
            // Find first number/currency token; everything before it is the item/service name
            const firstNum = line.match(/^(.*?)\s+((?:₦|ngn)?\s*\d[\d,]*(?:\.\d+)?.*)$/i);
            if (!firstNum) continue;
            namePart = firstNum[1].replace(/[:\-—|]+$/, '').trim();
            restPart = firstNum[2].trim();
        }

        if (!namePart || namePart.length < 2) continue;

        const prices = {};
        // Look for labeled pairs inside restPart: e.g. "Wash & Iron 1200, Dry Clean 1500" or "Sedan 4000 / SUV 5500"
        const segments = restPart.split(/[,;/|]+/).map((s) => s.trim()).filter(Boolean);
        let foundLabeled = false;

        for (const seg of segments) {
            const m = seg.match(/([A-Za-z][A-Za-z\s&+/\-]*?)\s*(?::|-|=)?\s*(?:₦|ngn)?\s*(\d[\d,]*(?:\.\d+)?)/i);
            if (m) {
                const key = isAuto ? detectAutoSizeKey(m[1]) : detectLaundryServiceKey(m[1]);
                const amt = parseAmountToken(m[2]);
                if (key && amt != null) {
                    prices[key] = amt;
                    foundLabeled = true;
                }
            }
        }

        // If no explicit labels on the line, assign numbers in natural column order
        if (!foundLabeled) {
            const nums = [];
            const re = /(?:₦|ngn)?\s*(\d[\d,]*(?:\.\d+)?)/gi;
            let match;
            while ((match = re.exec(restPart)) !== null) {
                const amt = parseAmountToken(match[1]);
                if (amt != null && amt >= 50) nums.push(amt);
            }
            if (nums.length) {
                if (isAuto) {
                    const order = ['sedan', 'suv', 'truck', 'van_bus', 'bike'];
                    nums.slice(0, order.length).forEach((amt, idx) => { prices[order[idx]] = amt; });
                } else if (nums.length === 1) {
                    prices.wash_iron = nums[0];
                } else {
                    const order = ['wash_fold', 'wash_iron', 'dry_cleaning', 'iron_only', 'commercial_laundry'];
                    nums.slice(0, order.length).forEach((amt, idx) => { prices[order[idx]] = amt; });
                }
            }
        }

        if (Object.keys(prices).length) {
            out.push(isAuto
                ? { id: 'auto_' + (out.length + 1), name: namePart, prices }
                : { id: 'item_' + (out.length + 1), name: namePart, category: guessLaundryCategory(namePart), prices }
            );
        }
    }

    return isAuto ? sanitizeAutoPriceList(out) : sanitizePriceList(out);
}

/**
 * Lightweight pure-Node PDF text extractor (supports plain & FlateDecode streams).
 */
function extractTextFromPdfBuffer(buf) {
    if (!Buffer.isBuffer(buf)) return '';
    const latin = buf.toString('latin1');
    const chunks = [];

    const collectTextOps = (src) => {
        const strMatches = src.match(/\((?:\\.|[^\\)])*\)\s*(?:Tj|'|")|\[(?:[^\]])*\]\s*TJ/g) || [];
        for (const token of strMatches) {
            const inner = token.match(/\((?:\\.|[^\\)])*\)/g) || [];
            const line = inner
                .map((p) => p.slice(1, -1).replace(/\\([()\\])/g, '$1'))
                .join(' ')
                .trim();
            if (line) chunks.push(line);
        }
    };

    collectTextOps(latin);

    // Also try decompressing FlateDecode streams
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m;
    while ((m = streamRe.exec(latin)) !== null) {
        try {
            const raw = Buffer.from(m[1], 'latin1');
            const inflated = zlib.inflateSync(raw).toString('latin1');
            collectTextOps(inflated);
        } catch (_) {
            // non-flate stream
        }
    }

    return chunks.join('\n');
}

async function extractTextFromImageDataUrl(dataUrl) {
    const m = String(dataUrl || '').match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
    if (!m) throw new Error('Invalid image data URL');
    const imgBuf = Buffer.from(m[1], 'base64');
    const Tesseract = require('tesseract.js');
    const result = await Tesseract.recognize(imgBuf, 'eng');
    return (result && result.data && result.data.text) ? result.data.text : '';
}

module.exports = {
    parsePriceListText,
    extractTextFromPdfBuffer,
    extractTextFromImageDataUrl,
    guessLaundryCategory,
    PRICE_CATEGORIES
};
