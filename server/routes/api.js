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

// ── Device cache: Map<ps_key, { psKey, deviceType }> ─────────────────────────
// Keyed by ps_key (not device_sn) so meter devices with device_sn=null are included.
// ps_key format: {ps_id}_{device_type}_{channel}_{index}  e.g. "5924792_7_1_1"
const _deviceCache = new Map();

// Extract device_type from ps_key string (segment 1, 0-indexed)
function deviceTypeFromPsKey(psKey) {
    if (!psKey) return null;
    const parts = String(psKey).split('_');
    return parts.length >= 2 ? Number(parts[1]) : null;
}

// Helper — populate _deviceCache from a device page list
function cacheDevices(devList) {
    for (const dev of devList) {
        if (!dev.ps_key) continue;
        // Prefer device_type field; fall back to parsing ps_key
        const deviceType = dev.device_type != null
            ? Number(dev.device_type)
            : deviceTypeFromPsKey(dev.ps_key);
        if (deviceType == null) continue;

        _deviceCache.set(String(dev.ps_key), { psKey: dev.ps_key, deviceType });

        // Also keep flat ps_key map (keyed by device_sn where available)
        if (dev.device_sn) _psKeyMap.set(String(dev.device_sn), dev.ps_key);
    }
    if (devList.length > 0) {
        console.log(`[INFO] Cached ${_deviceCache.size} device(s):`,
            [..._deviceCache.values()].map(d => `${d.psKey}(type ${d.deviceType})`).join(', '));
    }
}

// Find the first cached device matching a given device_type
function getDeviceByType(deviceType) {
    for (const entry of _deviceCache.values()) {
        if (entry.deviceType === Number(deviceType)) return entry;
    }
    return null;
}

// ── Build a curl string for getDeviceRealTimeData (for debug logging) ─────────
function buildCurl(secretKey, appKey, token, deviceType, pointIds, psKeyList) {
    const body = JSON.stringify({
        appkey:        appKey,
        token,
        device_type:   deviceType,
        point_id_list: pointIds,
        ps_key_list:   psKeyList,
        curPage:       1,
        size:          10
    }, null, 2);
    return `curl --location '${BASE_URL}/getDeviceRealTimeData' \\\n` +
           `--header 'x-access-key: ${secretKey}' \\\n` +
           `--header 'sys_code: ${SYS_CODE}' \\\n` +
           `--header 'Content-Type: application/json;charset=UTF-8' \\\n` +
           `--data '${body}'`;
}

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

        // Cache ps_key + device_type for all devices
        const devList = data?.result_data?.pageList ?? [];
        cacheDevices(devList);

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

// GET /api/ess  — real-time data for the Energy Storage System (device_type 14)
router.get('/ess', async (req, res) => {
    try {
        const creds = getCreds();

        // Ensure device cache is populated
        if (_deviceCache.size === 0) {
            console.log('[INFO] Device cache empty — fetching devices first…');
            if (!_psId) {
                const stationsData = await sungrowPostWithRetry('/getPowerStationList',
                    (tok) => ({ appkey: creds.appKey, token: tok, curPage: 1, size: 10 }),
                    creds.secretKey
                );
                if (stationsData._authError) return res.status(401).json({ error: 'Not authenticated' });
                const list = stationsData?.result_data?.pageList ?? [];
                if (list.length === 0) return res.status(404).json({ error: 'No power stations found' });
                _psId = String(list[0].ps_id);
            }
            const devData = await sungrowPostWithRetry('/getDeviceList',
                (tok) => ({ appkey: creds.appKey, token: tok, ps_id: _psId, curPage: 1, size: 50 }),
                creds.secretKey
            );
            if (devData._authError) return res.status(401).json({ error: 'Not authenticated' });
            cacheDevices(devData?.result_data?.pageList ?? []);
        }

        // device_type 14 = Energy Storage System
        const essDevice = getDeviceByType(14);
        if (!essDevice) {
            return res.status(404).json({ error: 'No Energy Storage System device (type 14) found in device list' });
        }

        const POINT_IDS_ESS = [
            '13003','13002','13126','13125','13007','13008','18068','13173','18065',
            '13172','13175','13174','13130','13012','13011','13176','18062','13157',
            '13112','13035','13116','13119','13160','13162','13161','13163','13001',
            '13122','13121','13146','13148','13147','13106','13029','13105','13149',
            '13028','13150','13034','13199','13013','13134','13137','13139','13018',
            '13138','13019','13140','13142','13141','13188','13144','13187','13143','18095'
        ];

        const curl = buildCurl(creds.secretKey, creds.appKey, '***', essDevice.deviceType, POINT_IDS_ESS, [essDevice.psKey]);
        console.log('[INFO] ESS curl:\n' + curl);

        const data = await sungrowPostWithRetry('/getDeviceRealTimeData',
            (tok) => ({
                appkey:        creds.appKey,
                token:         tok,
                device_type:   essDevice.deviceType,
                point_id_list: POINT_IDS_ESS,
                ps_key_list:   [essDevice.psKey],
                curPage:       1,
                size:          10
            }),
            creds.secretKey
        );
        if (data._authError) return res.status(401).json({ error: 'Not authenticated' });

        return res.json({ ...data, _curl: curl });
    } catch (err) {
        console.error('[ERROR] /api/ess crashed:', err);
        return res.status(500).json({ error: err.message, stack: err.stack });
    }
});

// GET /api/meter  — real-time data for the Meter (device_type 7)
router.get('/meter', async (req, res) => {
    try {
        const creds = getCreds();

        // Ensure device cache is populated
        if (_deviceCache.size === 0) {
            console.log('[INFO] Device cache empty — fetching devices first…');
            if (!_psId) {
                const stationsData = await sungrowPostWithRetry('/getPowerStationList',
                    (tok) => ({ appkey: creds.appKey, token: tok, curPage: 1, size: 10 }),
                    creds.secretKey
                );
                if (stationsData._authError) return res.status(401).json({ error: 'Not authenticated' });
                const list = stationsData?.result_data?.pageList ?? [];
                if (list.length === 0) return res.status(404).json({ error: 'No power stations found' });
                _psId = String(list[0].ps_id);
            }
            const devData = await sungrowPostWithRetry('/getDeviceList',
                (tok) => ({ appkey: creds.appKey, token: tok, ps_id: _psId, curPage: 1, size: 50 }),
                creds.secretKey
            );
            if (devData._authError) return res.status(401).json({ error: 'Not authenticated' });
            cacheDevices(devData?.result_data?.pageList ?? []);
        }

        // device_type 7 = Meter
        const meterDevice = getDeviceByType(7);
        if (!meterDevice) {
            return res.status(404).json({ error: 'No Meter device (type 7) found in device list' });
        }

        const POINT_IDS_METER = [
            '8030','8031','8062','8063','8032','8033','8034','8035','8038','8039',
            '8042','8043','8058','8059','8036','8037','8040','8041','8044','8045',
            '8060','8061','8000','8001','8002','8003','8004','8005','8006','8007',
            '8008','8064','8018','8022','8014','8026','8076','8077','8078','8084','8085'
        ];

        const curl = buildCurl(creds.secretKey, creds.appKey, '***', meterDevice.deviceType, POINT_IDS_METER, [meterDevice.psKey]);
        console.log('[INFO] Meter curl:\n' + curl);

        const data = await sungrowPostWithRetry('/getDeviceRealTimeData',
            (tok) => ({
                appkey:        creds.appKey,
                token:         tok,
                device_type:   meterDevice.deviceType,
                point_id_list: POINT_IDS_METER,
                ps_key_list:   [meterDevice.psKey],
                curPage:       1,
                size:          10
            }),
            creds.secretKey
        );
        if (data._authError) return res.status(401).json({ error: 'Not authenticated' });

        return res.json({ ...data, _curl: curl });
    } catch (err) {
        console.error('[ERROR] /api/meter crashed:', err);
        return res.status(500).json({ error: err.message, stack: err.stack });
    }
});

// GET /api/battery  — real-time data for the Battery (device_type 43)
router.get('/battery', async (req, res) => {
    try {
        const creds = getCreds();

        // Ensure device cache is populated
        if (_deviceCache.size === 0) {
            console.log('[INFO] Device cache empty — fetching devices first…');
            if (!_psId) {
                const stationsData = await sungrowPostWithRetry('/getPowerStationList',
                    (tok) => ({ appkey: creds.appKey, token: tok, curPage: 1, size: 10 }),
                    creds.secretKey
                );
                if (stationsData._authError) return res.status(401).json({ error: 'Not authenticated' });
                const list = stationsData?.result_data?.pageList ?? [];
                if (list.length === 0) return res.status(404).json({ error: 'No power stations found' });
                _psId = String(list[0].ps_id);
            }
            const devData = await sungrowPostWithRetry('/getDeviceList',
                (tok) => ({ appkey: creds.appKey, token: tok, ps_id: _psId, curPage: 1, size: 50 }),
                creds.secretKey
            );
            if (devData._authError) return res.status(401).json({ error: 'Not authenticated' });
            cacheDevices(devData?.result_data?.pageList ?? []);
        }

        // device_type 43 = Battery
        const battDevice = getDeviceByType(43);
        if (!battDevice) {
            return res.status(404).json({ error: 'No Battery device (type 43) found in device list' });
        }

        const POINT_IDS_BATTERY = [
            '58601','58602','58603','58604','58605','58606','58607','58608',
            '58609','58610','58611','58612','58613','58614','58615','58616',
            '58617','58618','58619','58620','58621','58622','58623','58624',
            '58625','58626','58627','58628','58629','58630','58631','58632',
            '58633','58635','58636'
        ];

        const curl = buildCurl(creds.secretKey, creds.appKey, '***', battDevice.deviceType, POINT_IDS_BATTERY, [battDevice.psKey]);
        console.log('[INFO] Battery curl:\n' + curl);

        const data = await sungrowPostWithRetry('/getDeviceRealTimeData',
            (tok) => ({
                appkey:        creds.appKey,
                token:         tok,
                device_type:   battDevice.deviceType,
                point_id_list: POINT_IDS_BATTERY,
                ps_key_list:   [battDevice.psKey],
                curPage:       1,
                size:          10
            }),
            creds.secretKey
        );
        if (data._authError) return res.status(401).json({ error: 'Not authenticated' });

        // Auto-retry once on token-invalid (E00003)
        if (data?.result_code === 'E00003' || data?.result_msg === 'er_token_login_invalid') {
            console.warn('[WARN] Battery: token invalid (E00003) — re-logging in…');
            await login();
            if (!_token) return res.status(401).json({ error: 'Re-authentication failed' });
            const retryData = await sungrowPost('/getDeviceRealTimeData', {
                appkey:        creds.appKey,
                token:         _token,
                device_type:   battDevice.deviceType,
                point_id_list: POINT_IDS_BATTERY,
                ps_key_list:   [battDevice.psKey],
                curPage:       1,
                size:          10
            }, creds.secretKey);
            return res.json({ ...retryData, _curl: curl });
        }

        return res.json({ ...data, _curl: curl });
    } catch (err) {
        console.error('[ERROR] /api/battery crashed:', err);
        return res.status(500).json({ error: err.message, stack: err.stack });
    }
});

// GET /api/commmodule  — real-time data for the Communication Module (device_type 22)
router.get('/commmodule', async (req, res) => {
    try {
        const creds = getCreds();

        if (_deviceCache.size === 0) {
            console.log('[INFO] Device cache empty — fetching devices first…');
            if (!_psId) {
                const stationsData = await sungrowPostWithRetry('/getPowerStationList',
                    (tok) => ({ appkey: creds.appKey, token: tok, curPage: 1, size: 10 }),
                    creds.secretKey
                );
                if (stationsData._authError) return res.status(401).json({ error: 'Not authenticated' });
                const list = stationsData?.result_data?.pageList ?? [];
                if (list.length === 0) return res.status(404).json({ error: 'No power stations found' });
                _psId = String(list[0].ps_id);
            }
            const devData = await sungrowPostWithRetry('/getDeviceList',
                (tok) => ({ appkey: creds.appKey, token: tok, ps_id: _psId, curPage: 1, size: 50 }),
                creds.secretKey
            );
            if (devData._authError) return res.status(401).json({ error: 'Not authenticated' });
            cacheDevices(devData?.result_data?.pageList ?? []);
        }

        // device_type 22 = Communication Module
        const commDevice = getDeviceByType(22);
        if (!commDevice) {
            return res.status(404).json({ error: 'No Communication Module device (type 22) found in device list' });
        }

        const POINT_IDS_COMM = ['23001', '23014', '23008'];

        const curl = buildCurl(creds.secretKey, creds.appKey, '***', commDevice.deviceType, POINT_IDS_COMM, [commDevice.psKey]);
        console.log('[INFO] CommModule curl:\n' + curl);

        let data = await sungrowPostWithRetry('/getDeviceRealTimeData',
            (tok) => ({
                appkey:        creds.appKey,
                token:         tok,
                device_type:   commDevice.deviceType,
                point_id_list: POINT_IDS_COMM,
                ps_key_list:   [commDevice.psKey],
                curPage:       1,
                size:          10
            }),
            creds.secretKey
        );
        if (data._authError) return res.status(401).json({ error: 'Not authenticated' });

        // Auto-retry once on token-invalid (E00003)
        if (data?.result_code === 'E00003' || data?.result_msg === 'er_token_login_invalid') {
            console.warn('[WARN] CommModule: token invalid (E00003) — re-logging in…');
            await login();
            if (!_token) return res.status(401).json({ error: 'Re-authentication failed' });
            data = await sungrowPost('/getDeviceRealTimeData', {
                appkey:        creds.appKey,
                token:         _token,
                device_type:   commDevice.deviceType,
                point_id_list: POINT_IDS_COMM,
                ps_key_list:   [commDevice.psKey],
                curPage:       1,
                size:          10
            }, creds.secretKey);
        }

        return res.json({ ...data, _curl: curl });
    } catch (err) {
        console.error('[ERROR] /api/commmodule crashed:', err);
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
