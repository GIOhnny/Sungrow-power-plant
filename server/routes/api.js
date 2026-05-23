'use strict';

const express = require('express');

const router = express.Router();

const BASE_URL  = 'https://gateway.isolarcloud.eu/openapi';
const SYS_CODE  = '901';

// ── Credentials (injected at runtime by run.sh via env vars) ─────────────────
function getCreds() {
    return {
        appKey:      process.env.APP_KEY       || '',
        secretKey:   process.env.SECRET_KEY    || '',
        userAccount: process.env.USER_ACCOUNT  || '',
        userPassword:process.env.USER_PASSWORD || ''
    };
}

// ── Token cache ───────────────────────────────────────────────────────────────
let _token     = null;
let _tokenTime = 0;
const TOKEN_TTL_MS = 55 * 60 * 1000; // refresh 5 min before the 1h iSolarCloud expiry

// ── ps_id cache (populated after first successful /api/stations call) ─────────
let _psId = null;

// ── ps_key cache: Map<device_sn, ps_key> ─────────────────────────────────────
const _psKeyMap = new Map();

// ── Translation cache + helper (zh-CN → en via Google Translate free endpoint) ─
const _translationCache = new Map();

// Known Sungrow strings — resolved instantly without any network call
const KNOWN_TRANSLATIONS = {
    // type_name
    '电表':           'Electricity Meter',
    '储能逆变器':     'Energy Storage Inverter',
    '通信模块':       'Communication Module',
    '电池':           'Battery',
    '逆变器':         'Inverter',
    '采集器':         'Data Logger',
    '汇流箱':         'Combiner Box',
    '智能电表':       'Smart Meter',
    '家庭储能':       'Home Energy Storage',
    '家庭能源管理器': 'Home Energy Manager',
    '单元':           'Unit',
    '并网点':         'Grid Connection Point',
    // factory_name
    '江苏林洋电子有限公司':   'Linyang Electronics Co., Ltd.',
    '阳光电源股份有限公司':   'Sungrow Power Supply Co., Ltd.',
    '比亚迪股份有限公司':     'BYD Co., Ltd.',
    '宁德时代新能源科技股份有限公司': 'CATL Co., Ltd.',
};

function needsTranslation(text) {
    if (!text || typeof text !== 'string') return false;
    // Contains any CJK unified ideograph
    return /[\u4e00-\u9fff]/.test(text);
}

async function translateZh(text) {
    if (!needsTranslation(text)) return text;

    // 1. known static map (instant)
    if (KNOWN_TRANSLATIONS[text]) return KNOWN_TRANSLATIONS[text];

    // 2. runtime cache
    if (_translationCache.has(text)) return _translationCache.get(text);

    // 3. Google Translate free endpoint (no key required)
    try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=en&dt=t&q=${encodeURIComponent(text)}`;
        const res  = await fetch(url, { signal: AbortSignal.timeout(5000) });
        const json = await res.json();
        // Response structure: [ [ ["translated","original",...], ... ], ... ]
        const translated = json?.[0]?.map(seg => seg?.[0] ?? '').join('').trim();
        const result = translated || text;
        _translationCache.set(text, result);
        console.log(`[TRANSLATE] "${text}" → "${result}"`);
        return result;
    } catch (err) {
        console.warn(`[TRANSLATE] Failed to translate "${text}":`, err.message);
        _translationCache.set(text, text); // cache original to avoid retry storm
        return text;
    }
}

async function translateDevices(pageList) {
    if (!Array.isArray(pageList)) return pageList;
    return Promise.all(pageList.map(async (dev) => {
        const [type_name, factory_name] = await Promise.all([
            translateZh(dev.type_name),
            translateZh(dev.factory_name),
        ]);
        return { ...dev, type_name, factory_name };
    }));
}

function tokenExpired() {
    return !_token || (Date.now() - _tokenTime) > TOKEN_TTL_MS;
}

// ── iSolarCloud helpers ───────────────────────────────────────────────────────
async function sungrowPost(endpoint, body, secretKey) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
        method:  'POST',
        headers: {
            'User-Agent':   'Home Assistant',
            'x-access-key': secretKey,
            'sys_code':     SYS_CODE,
            'Content-Type': 'application/json;charset=UTF-8'
        },
        body: JSON.stringify(body)
    });

    // Read as ArrayBuffer so we can inspect the raw bytes
    const buf   = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);

    // Log first 6 bytes for diagnostics
    const hexPrefix = Array.from(bytes.slice(0, 6)).map(b => b.toString(16).padStart(2, '0')).join(' ');
    console.log(`[DEBUG] ${endpoint} — first bytes: ${hexPrefix} — status: ${res.status}`);

    // Strip UTF-8 BOM (EF BB BF) if present
    const start  = (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) ? 3 : 0;
    const text   = new TextDecoder('utf-8').decode(bytes.slice(start));

    // Strip any remaining zero-width / non-breaking space chars
    const clean  = text.replace(/^\s*\uFEFF+/, '').trim();

    try {
        return JSON.parse(clean);
    } catch (err) {
        console.error('[ERROR] JSON parse failed:', err.message);
        console.error('[ERROR] Raw text (first 300):', text.slice(0, 300));
        return { result_msg: 'parse_error', _raw: text.slice(0, 500) };
    }
}

async function login() {
    const creds = getCreds();
    console.log('[INFO] Logging in to iSolarCloud…');
    const data = await sungrowPost('/login', {
        appkey:        creds.appKey,
        user_account:  creds.userAccount,
        user_password: creds.userPassword
    }, creds.secretKey);

    console.log('[DEBUG] Login response:', JSON.stringify(data).slice(0, 300));

    const msg = data?.result_msg ?? '';
    if (msg === 'success') {
        _token     = data?.result_data?.token ?? null;
        _tokenTime = Date.now();
        console.log('[INFO] Login successful, token acquired.');
    } else {
        _token = null;
        console.error('[ERROR] Login failed:', msg);
    }
    return { success: msg === 'success', result_msg: msg, data };
}

async function ensureToken() {
    if (tokenExpired()) {
        await login();
    }
    return _token;
}

// ── Routes ────────────────────────────────────────────────────────────────────

// GET /api/status  — login status + masked credentials check
router.get('/status', async (req, res) => {
    try {
        const creds   = getCreds();
        const missing = [];
        if (!creds.appKey)       missing.push('app_key');
        if (!creds.secretKey)    missing.push('secret_key');
        if (!creds.userAccount)  missing.push('user_account');
        if (!creds.userPassword) missing.push('user_password');

        if (missing.length > 0) {
            return res.json({ connected: false, missing });
        }

        const loginResult = await login();
        return res.json({
            connected:  !!_token,
            missing:    [],
            result_msg: loginResult.result_msg,
            raw:        loginResult.data
        });
    } catch (err) {
        console.error('[ERROR] /api/status crashed:', err);
        return res.status(500).json({ connected: false, missing: [], error: err.message, stack: err.stack });
    }
});

// GET /api/stations  — power station list
router.get('/stations', async (req, res) => {
    try {
        const creds = getCreds();

        let token = await ensureToken();
        if (!token) {
            return res.status(401).json({ error: 'Not authenticated' });
        }

        let data = await sungrowPost('/getPowerStationList', {
            appkey:  creds.appKey,
            token,
            curPage: 1,
            size:    10
        }, creds.secretKey);

        // Token expired mid-session — re-login once and retry
        const code = data?.result_code ?? '';
        const msg  = (data?.result_msg ?? '').toLowerCase();
        if (code === '303' || code === 303 || msg.includes('token') || msg.includes('expire')) {
            console.warn('[WARN] Token expired — re-authenticating…');
            await login();
            token = _token;
            if (!token) {
                return res.status(401).json({ error: 'Re-authentication failed' });
            }
            data = await sungrowPost('/getPowerStationList', {
                appkey:  creds.appKey,
                token,
                curPage: 1,
                size:    10
            }, creds.secretKey);
        }

        // Cache ps_id from first station for use by /api/devices
        const pageList = data?.result_data?.pageList ?? [];
        if (!_psId && pageList.length > 0) {
            _psId = String(pageList[0].ps_id);
            console.log(`[INFO] Cached ps_id from stations: ${_psId}`);
        }

        return res.json(data);
    } catch (err) {
        console.error('[ERROR] /api/stations crashed:', err);
        return res.status(500).json({ error: err.message, stack: err.stack });
    }
});

// ── Helper: call an endpoint with automatic token-retry on expiry ─────────────
async function sungrowPostWithRetry(endpoint, bodyFn, secretKey) {
    let token = await ensureToken();
    if (!token) return { _authError: true };

    let data = await sungrowPost(endpoint, bodyFn(token), secretKey);

    const code = data?.result_code ?? '';
    const msg  = (data?.result_msg ?? '').toLowerCase();
    if (code === '303' || code === 303 || msg.includes('token') || msg.includes('expire')) {
        console.warn('[WARN] Token expired — re-authenticating…');
        await login();
        token = _token;
        if (!token) return { _authError: true };
        data = await sungrowPost(endpoint, bodyFn(token), secretKey);
    }
    return data;
}

// GET /api/devices  — device list for the first known plant
router.get('/devices', async (req, res) => {
    try {
        const creds = getCreds();

        // Resolve ps_id: use cached value or fetch stations first
        if (!_psId) {
            console.log('[INFO] ps_id not cached — fetching stations first…');
            const stationsData = await sungrowPostWithRetry('/getPowerStationList',
                (tok) => ({ appkey: creds.appKey, token: tok, curPage: 1, size: 10 }),
                creds.secretKey
            );
            if (stationsData._authError) return res.status(401).json({ error: 'Not authenticated' });
            const list = stationsData?.result_data?.pageList ?? [];
            if (list.length === 0) return res.status(404).json({ error: 'No power stations found — cannot determine ps_id' });
            _psId = String(list[0].ps_id);
            console.log(`[INFO] Cached ps_id: ${_psId}`);
        }

        const data = await sungrowPostWithRetry('/getDeviceList',
            (tok) => ({ appkey: creds.appKey, token: tok, ps_id: _psId, curPage: 1, size: 50 }),
            creds.secretKey
        );
        if (data._authError) return res.status(401).json({ error: 'Not authenticated' });

        // Cache ps_key for each device keyed by device_sn
        const devList = data?.result_data?.pageList ?? [];
        for (const dev of devList) {
            if (dev.device_sn && dev.ps_key) {
                _psKeyMap.set(String(dev.device_sn), dev.ps_key);
            }
        }
        if (devList.length > 0) {
            console.log(`[INFO] Cached ps_key for ${_psKeyMap.size} device(s)`);
        }

        // Translate type_name and factory_name from Chinese to English
        const translatedList = await translateDevices(devList);
        const responseData = {
            ...data,
            result_data: {
                ...data.result_data,
                pageList: translatedList
            }
        };

        return res.json(responseData);
    } catch (err) {
        console.error('[ERROR] /api/devices crashed:', err);
        return res.status(500).json({ error: err.message, stack: err.stack });
    }
});

// GET /api/pskeys  — expose cached ps_key map (device_sn → ps_key)
router.get('/pskeys', (req, res) => {
    const obj = {};
    _psKeyMap.forEach((v, k) => { obj[k] = v; });
    return res.json(obj);
});

module.exports = router;
