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

// ── Retry button ──────────────────────────────────────────────────────────────

document.getElementById('btnRetry').addEventListener('click', () => {
    log('info', 'Retry connection triggered by user');
    checkConnection();
});

// ── Init ──────────────────────────────────────────────────────────────────────

log('info', 'App initialised — config loaded', {
    appKey:      window.SUNGROW_CONFIG?.appKey      ? '***' : '(empty)',
    secretKey:   window.SUNGROW_CONFIG?.secretKey   ? '***' : '(empty)',
    userAccount: window.SUNGROW_CONFIG?.userAccount ? '***' : '(empty)',
    userPassword:window.SUNGROW_CONFIG?.userPassword? '***' : '(empty)'
});

checkConnection();
setInterval(checkConnection, 5 * 60 * 1000);

