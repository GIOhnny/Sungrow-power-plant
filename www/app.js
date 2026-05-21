let _token = null;

async function checkConnection() {
    const cfg = window.SUNGROW_CONFIG || {};
    const dot   = document.getElementById('statusDot');
    const label = document.getElementById('statusLabel');
    const btn   = document.getElementById('btnCopyToken');

    dot.className     = 'status-dot checking';
    label.textContent = 'Connecting…';
    btn.style.display = 'none';

    try {
        const res = await fetch('https://gateway.isolarcloud.eu/openapi/login', {
            method: 'POST',
            headers: {
                'User-Agent':   'Home Assistant',
                'x-access-key':  cfg.secretKey  || '',
                'sys_code':      '901',
                'Content-Type':  'application/json;charset=UTF-8'
            },
            body: JSON.stringify({
                appkey:        cfg.appKey       || '',
                user_account:  cfg.userAccount  || '',
                user_password: cfg.userPassword || ''
            })
        });

        if (res.ok) {
            const data = await res.json();
            // Token is commonly at data.result_data.token or data.token
            _token = data?.result_data?.token ?? data?.token ?? JSON.stringify(data);

            dot.className     = 'status-dot connected';
            label.textContent = 'Status: Connected';
            btn.style.display = 'inline-block';
        } else {
            throw new Error(`HTTP ${res.status}`);
        }
    } catch (err) {
        dot.className     = 'status-dot disconnected';
        label.textContent = 'Status: Disconnected';
        btn.style.display = 'none';
        console.error('Login failed:', err);
    }
}

document.getElementById('btnCopyToken').addEventListener('click', async () => {
    if (!_token) return;
    await navigator.clipboard.writeText(_token);
    const btn = document.getElementById('btnCopyToken');
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => {
        btn.textContent = 'Copy token';
        btn.classList.remove('copied');
    }, 2000);
});

// Run on load, then refresh every 5 minutes
checkConnection();
setInterval(checkConnection, 5 * 60 * 1000);
