let _token = null;

// ── Helpers ──────────────────────────────────────────────────────────────────

function log(level, message, data) {
    const ts = new Date().toISOString();
    const prefix = `[${ts}] [${level.toUpperCase()}] [Login API]`;
    if (data !== undefined) {
        console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](prefix, message, data);
    } else {
        console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](prefix, message);
    }
}

function setResponseBox(data) {
    const box       = document.getElementById('responseBox');
    const timestamp = document.getElementById('responseTimestamp');
    box.textContent = JSON.stringify(data, null, 2);
    timestamp.textContent = `Last call: ${new Date().toLocaleTimeString()}`;
}

function setCurlBox(cfg, requestBody) {
    const maskedBody = {
        ...requestBody,
        user_password: requestBody.user_password ? '***' : '(empty)'
    };
    const curl =
`curl --location 'https://gateway.isolarcloud.eu/openapi/login' \\
  --header 'User-Agent: Home Assistant' \\
  --header 'x-access-key: ${cfg.secretKey ? '***' : '(empty)'}' \\
  --header 'sys_code: 901' \\
  --header 'Content-Type: application/json;charset=UTF-8' \\
  --data-raw '${JSON.stringify(maskedBody, null, 2)}'`;
    document.getElementById('curlBox').textContent = curl;
}

// ── Connection check ──────────────────────────────────────────────────────────

async function checkConnection() {
    const cfg   = window.SUNGROW_CONFIG || {};
    const dot   = document.getElementById('statusDot');
    const label = document.getElementById('statusLabel');
    const btn   = document.getElementById('btnCopyToken');

    dot.className     = 'status-dot checking';
    label.textContent = 'Connecting…';
    btn.style.display = 'none';

    // ── Guard: abort if any credential is missing ──
    const missing = [];
    if (!cfg.appKey)       missing.push('app_key');
    if (!cfg.secretKey)    missing.push('secret_key');
    if (!cfg.userAccount)  missing.push('user_account');
    if (!cfg.userPassword) missing.push('user_password');

    if (missing.length > 0) {
        log('warn', `Missing credentials — aborting API call. Missing: ${missing.join(', ')}`);
        dot.className     = 'status-dot disconnected';
        label.textContent = 'Status: Missing credentials';
        document.getElementById('credentialsWarning').classList.remove('hidden');
        setResponseBox({ error: 'API call aborted — missing credentials', missing });
        setCurlBox(cfg, {
            appkey:       cfg.appKey      || '(missing)',
            user_account: cfg.userAccount || '(missing)',
            user_password: cfg.userPassword || '(missing)'
        });
        return;
    }

    document.getElementById('credentialsWarning').classList.add('hidden');

    const requestBody = {
        appkey:        cfg.appKey       || '',
        user_account:  cfg.userAccount  || '',
        user_password: cfg.userPassword || ''
    };

    const requestHeaders = {
        'User-Agent':   'Home Assistant',
        'x-access-key':  cfg.secretKey  || '',
        'sys_code':      '901',
        'Content-Type':  'application/json;charset=UTF-8'
    };

    log('info', 'Sending login request', {
        url: 'https://gateway.isolarcloud.eu/openapi/login',
        headers: { ...requestHeaders, 'x-access-key': cfg.secretKey ? '***' : '(empty)' },
        body: { ...requestBody, user_password: requestBody.user_password ? '***' : '(empty)' }
    });

    setCurlBox(cfg, requestBody);

    try {
        const res = await fetch('https://gateway.isolarcloud.eu/openapi/login', {
            method: 'POST',
            headers: requestHeaders,
            body: JSON.stringify(requestBody)
        });

        log('info', `Response received — HTTP ${res.status} ${res.statusText}`);

        const data = await res.json();

        log('info', 'Response body', data);
        setResponseBox({ status: res.status, statusText: res.statusText, body: data });

        if (res.ok) {
            const resultMsg = data?.result_msg ?? data?.result_code ?? '';
            log('info', `result_msg received: "${resultMsg}"`);

            if (resultMsg === 'success') {
                _token = data?.result_data?.token ?? data?.token ?? null;

                if (_token) {
                    log('info', 'Token extracted successfully');
                } else {
                    log('warn', 'result_msg is success but no token found in result_data.token or token', data);
                }

                dot.className     = 'status-dot connected';
                label.textContent = 'Status: Connected';
                btn.style.display = _token ? 'inline-block' : 'none';

            } else if (resultMsg === 'er_invalid_appkey') {
                log('warn', 'Login failed: invalid App Key');
                dot.className     = 'status-dot disconnected';
                label.textContent = 'Status: Error - invalid APPKEY';
                btn.style.display = 'none';

            } else {
                log('warn', `Login failed with result_msg: "${resultMsg}"`, data);
                dot.className     = 'status-dot disconnected';
                label.textContent = `Status: Error - ${resultMsg || 'unknown'}`;
                btn.style.display = 'none';
            }
        } else {
            log('warn', `Non-200 HTTP status received: ${res.status}`, data);
            dot.className     = 'status-dot disconnected';
            label.textContent = `Status: Error (${res.status})`;
        }
    } catch (err) {
        log('error', 'API call failed', err.message);
        setResponseBox({ error: err.message, timestamp: new Date().toISOString() });
        dot.className     = 'status-dot disconnected';
        label.textContent = 'Status: Disconnected';
        btn.style.display = 'none';
    }
}

// ── Copy token ────────────────────────────────────────────────────────────────

function copyToClipboard(text) {
    // Prefer modern Clipboard API (requires HTTPS / secure context)
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
    }
    // Fallback for HTTP (HA Ingress over plain HTTP)
    return new Promise((resolve, reject) => {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity  = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        ok ? resolve() : reject(new Error('execCommand copy failed'));
    });
}

document.getElementById('btnCopyToken').addEventListener('click', async () => {
    if (!_token) {
        log('warn', 'Copy token clicked but no token available');
        return;
    }
    try {
        await copyToClipboard(_token);
        log('info', 'Token copied to clipboard');
        const btn = document.getElementById('btnCopyToken');
        btn.textContent = 'Copied!';
        btn.classList.add('copied');
        setTimeout(() => {
            btn.textContent = 'Copy token';
            btn.classList.remove('copied');
        }, 2000);
    } catch (err) {
        log('error', 'Failed to copy token to clipboard', err.message);
    }
});

// ── Power Station API ─────────────────────────────────────────────────────────

async function fetchPowerStationList() {
    const cfg = window.SUNGROW_CONFIG || {};
    const listEl = document.getElementById('stationList');
    const tsEl   = document.getElementById('stationTimestamp');

    listEl.innerHTML = '<p class="placeholder">Loading…</p>';

    // Ensure we have a token — login first if needed
    if (!_token) {
        log('info', 'No token yet — running login before fetchPowerStationList');
        await checkConnection();
    }

    if (!_token) {
        listEl.innerHTML = '<p class="placeholder error">⚠️ Cannot load stations — login failed.</p>';
        return;
    }

    const result = await callPowerStationList(cfg, _token);

    // Token expired? Re-login once and retry
    if (result.expired) {
        log('warn', 'Token expired — re-authenticating…');
        await checkConnection();
        if (!_token) {
            listEl.innerHTML = '<p class="placeholder error">⚠️ Re-login failed.</p>';
            return;
        }
        const retry = await callPowerStationList(cfg, _token);
        renderStationList(retry.data, tsEl, listEl);
    } else {
        renderStationList(result.data, tsEl, listEl);
    }
}

async function callPowerStationList(cfg, token) {
    const requestBody = {
        appkey:  cfg.appKey || '',
        token:   token,
        curPage: 1,
        size:    10
    };

    // Show cURL equivalent before the call
    document.getElementById('stationCurlBox').textContent =
`curl --location 'https://gateway.isolarcloud.eu/openapi/getPowerStationList' \\
  --header 'x-access-key: ${cfg.secretKey ? '***' : '(empty)'}' \\
  --header 'sys_code: 901' \\
  --header 'Content-Type: application/json;charset=UTF-8' \\
  --data '${JSON.stringify({ ...requestBody, token: token ? '***' : '(empty)' }, null, 2)}'`;

    try {
        const res = await fetch('https://gateway.isolarcloud.eu/openapi/getPowerStationList', {
            method: 'POST',
            headers: {
                'x-access-key': cfg.secretKey || '',
                'sys_code':     '901',
                'Content-Type': 'application/json;charset=UTF-8'
            },
            body: JSON.stringify(requestBody)
        });

        const data = await res.json();
        log('info', 'getPowerStationList response', data);

        // Show raw response
        document.getElementById('stationResponseBox').textContent =
            JSON.stringify({ status: res.status, statusText: res.statusText, body: data }, null, 2);

        const code = data?.result_code ?? data?.resultCode ?? '';
        const msg  = (data?.result_msg  ?? data?.resultMsg  ?? '').toLowerCase();

        // Detect token expiry — iSolarCloud returns result_code 303 or msg containing "token"
        if (code === '303' || code === 303 || msg.includes('token') || msg.includes('expire')) {
            return { expired: true, data: null };
        }

        return { expired: false, data };
    } catch (err) {
        log('error', 'getPowerStationList call failed', err.message);
        document.getElementById('stationResponseBox').textContent =
            JSON.stringify({ error: err.message }, null, 2);
        return { expired: false, data: { error: err.message } };
    }
}

function renderStationList(data, tsEl, listEl) {
    tsEl.textContent = `Last updated: ${new Date().toLocaleTimeString()}`;

    if (!data) {
        listEl.innerHTML = '<p class="placeholder error">⚠️ No data received.</p>';
        return;
    }

    const stations = data?.result_data?.pageList ?? [];

    if (!Array.isArray(stations) || stations.length === 0) {
        listEl.innerHTML = `<p class="placeholder">No power stations found.</p>
            <pre class="raw-response">${JSON.stringify(data, null, 2)}</pre>`;
        return;
    }

    // ps_fault_status: 1 = Fault, 2 = Alarm, 3 = Normal
    const faultLabel = { 1: '🔴 Fault', 2: '⚠️ Alarm', 3: '✅ Normal' };

    listEl.innerHTML = stations.map(s => {
        const isOnline   = s.ps_status === 1;
        const faultStr   = faultLabel[s.ps_fault_status] ?? '—';

        // Energy fields: API returns "度" (Chinese kWh) — always display as kWh
        const currPower   = s.curr_power?.value   != null ? `${s.curr_power.value} W`    : '—';
        const todayEnergy = s.today_energy?.value != null ? `${s.today_energy.value} kWh` : '—';
        const totalEnergy = s.total_energy?.value != null ? `${s.total_energy.value} kWh` : '—';
        const capacity    = s.total_capcity?.value != null ? `${s.total_capcity.value} ${s.total_capcity.unit}` : '—';

        // total_income unit from API is locale-specific — always display as CNY
        const income      = s.total_income?.value != null ? `${s.total_income.value} CNY` : '—';
        const gridConn   = s.grid_connection_status === 1 ? '🔌 Grid-connected' : '🔌 Not grid-connected';

        return `
        <div class="station-card">
            <div class="station-header">
                <div class="station-name">${s.ps_name ?? '—'}</div>
                <div class="station-status ${isOnline ? 'online' : 'offline'}">
                    ${isOnline ? '● Online' : '● Offline'}
                </div>
            </div>
            <div class="station-location">📍 ${s.ps_location ?? '—'}</div>
            <div class="station-metrics">
                <div class="metric"><span class="metric-label">Current Power</span><span class="metric-value">${currPower}</span></div>
                <div class="metric"><span class="metric-label">Today's Energy</span><span class="metric-value">${todayEnergy}</span></div>
                <div class="metric"><span class="metric-label">Total Energy</span><span class="metric-value">${totalEnergy}</span></div>
                <div class="metric"><span class="metric-label">Capacity</span><span class="metric-value">${capacity}</span></div>
                <div class="metric"><span class="metric-label">Total Income</span><span class="metric-value">${income}</span></div>
                <div class="metric"><span class="metric-label">Fault Status</span><span class="metric-value">${faultStr}</span></div>
                <div class="metric"><span class="metric-label">Grid</span><span class="metric-value">${gridConn}</span></div>
                <div class="metric"><span class="metric-label">Installed</span><span class="metric-value">${s.install_date?.split(' ')[0] ?? '—'}</span></div>
            </div>
        </div>`;
    }).join('');
}

// ── Tab switching ─────────────────────────────────────────────────────────────

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
    });
});

// ── Retry button ──────────────────────────────────────────────────────────────

document.getElementById('btnRetry').addEventListener('click', () => {
    log('info', 'Retry connection triggered by user');
    checkConnection();
});

document.getElementById('btnRefreshStation').addEventListener('click', () => {
    log('info', 'Manual station refresh triggered');
    fetchPowerStationList();
});

// ── Init ──────────────────────────────────────────────────────────────────────

log('info', 'App initialised — config loaded', {
    appKey:      window.SUNGROW_CONFIG?.appKey      ? '***' : '(empty)',
    secretKey:   window.SUNGROW_CONFIG?.secretKey   ? '***' : '(empty)',
    userAccount: window.SUNGROW_CONFIG?.userAccount ? '***' : '(empty)',
    userPassword:window.SUNGROW_CONFIG?.userPassword? '***' : '(empty)'
});

checkConnection().then(() => fetchPowerStationList());
setInterval(checkConnection, 5 * 60 * 1000);
setInterval(fetchPowerStationList, 5 * 60 * 1000);

