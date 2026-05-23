'use strict';

const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {

        // ── State ─────────────────────────────────────────────────────────────
        const activeTab       = ref('power-station');
        const tabs = [
            { id: 'power-station', label: '⚡ Power Station' },
            { id: 'devices',       label: '🔌 Device List'   },
            { id: 'debug',         label: '🛠 Debug' }
        ];

        const connected       = ref(false);
        const missingCreds    = ref([]);

        const stations        = ref([]);
        const stationsLoading = ref(false);
        const stationError    = ref('');
        const stationTimestamp= ref('');
        const stationResponse = ref('');

        const loginResponse   = ref('');
        const loginTimestamp  = ref('');

        // ── Devices state ─────────────────────────────────────────────────────
        const devices          = ref([]);
        const devicesLoading   = ref(false);
        const devicesError     = ref('');
        const devicesTimestamp = ref('');
        const devicesResponse  = ref('');

        // ── Computed ──────────────────────────────────────────────────────────
        const statusDotClass = computed(() => ({
            connected:    connected.value && missingCreds.value.length === 0,
            disconnected: !connected.value || missingCreds.value.length > 0
        }));

        const statusLabel = computed(() => {
            if (missingCreds.value.length > 0) return 'Missing credentials';
            return connected.value ? 'Connected' : 'Disconnected';
        });

        // ── Device helpers ────────────────────────────────────────────────────
        function faultStatus(val) {
            return val === 1 ? '🔴 Fault' : val === 2 ? '⚠️ Alarm' : val === 4 ? '✅ Normal' : val ?? '—';
        }
        function deployStatus(val) {
            return val === '1' || val === 1 ? '✅ Deployed' : '⛔ Undeployed';
        }
        function claimStatus(val) {
            return val === 1 ? 'Claimed' : val === 0 ? 'Unclaimed' : val ?? '—';
        }
        // Returns ordered list of { label, value } rows for the device card
        function deviceFields(d) {
            const rows = [
                { label: 'Device Name',    value: d.device_name        ?? '—' },
                { label: 'Type',           value: d.type_name          ?? '—' },
                { label: 'Model',          value: d.device_model_code  ?? '—' },
                { label: 'Manufacturer',   value: d.factory_name       ?? '—' },
                { label: 'Serial Number',  value: d.device_sn          ?? '—' },
                { label: 'Comm. SN',       value: d.communication_dev_sn ?? '—' },
                { label: 'Device Type',    value: d.device_type        ?? '—' },
                { label: 'Channel ID',     value: d.chnnl_id           ?? '—' },
                { label: 'Device Code',    value: d.device_code        ?? '—' },
                { label: 'Plant ID',       value: d.ps_id              ?? '—' },
                { label: 'ps_key',         value: d.ps_key             ?? '—' },
                { label: 'Fault Status',   value: faultStatus(d.dev_fault_status) },
                { label: 'Deploy Status',  value: deployStatus(d.dev_status) },
                { label: 'Claim Status',   value: claimStatus(d.rel_state) },
                { label: 'Commissioned',   value: d.rel_time           ?? '—' },
                { label: 'UUID',           value: d.uuid               ?? '—' },
            ];
            // Firmware versions — only show populated fields
            const fw = d.firmware_version_info;
            if (fw) {
                const fwLabels = {
                    m_version:      'FW: Comm. Software',
                    system_version: 'FW: Comm. Hardware',
                    lcd_version:    'FW: ARM Software',
                    mdsp_version:   'FW: MDSP',
                    sdsp_version:   'FW: SDSP',
                    pvd_version:    'FW: String Monitor',
                    bat_version:    'FW: BMS Unit',
                    cpld_version:   'FW: CPLD',
                    temp_version:   'FW: Temp Board',
                };
                for (const [key, lbl] of Object.entries(fwLabels)) {
                    if (fw[key]) rows.push({ label: lbl, value: fw[key] });
                }
            }
            return rows;
        }

        // Badge colour for fault status
        function faultClass(val) {
            return val === 1 ? 'badge-fault' : val === 2 ? 'badge-warn' : 'badge-ok';
        }

        // ── Fault / grid helpers ──────────────────────────────────────────────
        const faultLabel = { 1: '🔴 Fault', 2: '⚠️ Alarm', 3: '✅ Normal' };

        function stationMetrics(s) {
            return [
                { label: 'Current Power',  value: s.curr_power?.value    != null ? `${s.curr_power.value} W`    : '—' },
                { label: "Today's Energy", value: s.today_energy?.value  != null ? `${s.today_energy.value} kWh`: '—' },
                { label: 'Total Energy',   value: s.total_energy?.value  != null ? `${s.total_energy.value} kWh`: '—' },
                { label: 'Capacity',       value: s.total_capcity?.value != null ? `${s.total_capcity.value} ${s.total_capcity.unit}` : '—' },
                { label: 'Total Income',   value: s.total_income?.value  != null ? `${s.total_income.value} CNY`: '—' },
                { label: 'Fault Status',   value: faultLabel[s.ps_fault_status] ?? '—' },
                { label: 'Grid',           value: s.grid_connection_status === 1 ? '🔌 Grid-connected' : '🔌 Not grid-connected' },
                { label: 'Installed',      value: s.install_date?.split(' ')[0] ?? '—' }
            ];
        }

        // ── Base URL — works both direct and behind HA Ingress prefix ─────────
        const BASE = window.location.pathname.replace(/\/[^/]*$/, '');

        // ── API calls (via Express proxy) ─────────────────────────────────────
        async function checkStatus() {
            try {
                const res  = await fetch(`${BASE}/api/status`);
                const text = await res.text();
                loginTimestamp.value = new Date().toLocaleTimeString();
                let data;
                try {
                    data = JSON.parse(text);
                } catch (_) {
                    loginResponse.value = text.slice(0, 2000);
                    connected.value     = false;
                    return;
                }
                connected.value      = data.connected;
                missingCreds.value   = data.missing ?? [];
                loginResponse.value  = JSON.stringify(data.raw ?? data, null, 2);
            } catch (err) {
                connected.value     = false;
                loginResponse.value = JSON.stringify({ error: err.message }, null, 2);
            }
        }

        async function fetchStations() {            stationsLoading.value = true;
            stationError.value    = '';
            try {
                const res  = await fetch(`${BASE}/api/stations`);
                const text = await res.text();
                let data;
                try {
                    data = JSON.parse(text);
                } catch (_) {
                    stationError.value    = 'Server returned non-JSON response';
                    stationResponse.value = text.slice(0, 2000);
                    return;
                }
                stationResponse.value  = JSON.stringify(data, null, 2);
                if (!res.ok) {
                    stationError.value = data?.error ?? `HTTP ${res.status}`;
                } else {
                    stations.value         = data?.result_data?.pageList ?? [];
                    stationTimestamp.value = new Date().toLocaleTimeString();
                }
            } catch (err) {
                stationError.value    = err.message;
                stationResponse.value = JSON.stringify({ error: err.message }, null, 2);
            } finally {
                stationsLoading.value = false;
            }
        }

        async function fetchDevices() {
            devicesLoading.value = true;
            devicesError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/devices`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    devicesError.value    = 'Server returned non-JSON response';
                    devicesResponse.value = text.slice(0, 2000);
                    return;
                }
                devicesResponse.value = JSON.stringify(data, null, 2);
                if (!res.ok) {
                    devicesError.value = data?.error ?? `HTTP ${res.status}`;
                } else {
                    devices.value          = data?.result_data?.pageList ?? [];
                    devicesTimestamp.value = new Date().toLocaleTimeString();
                }
            } catch (err) {
                devicesError.value    = err.message;
                devicesResponse.value = JSON.stringify({ error: err.message }, null, 2);
            } finally {
                devicesLoading.value = false;
            }
        }

        async function refresh() {
            await checkStatus();
            await fetchStations();
            await fetchDevices();
        }

        // ── Init + polling ────────────────────────────────────────────────────
        onMounted(async () => {
            await refresh();
            setInterval(refresh, 5 * 60 * 1000);
        });

        return {
            activeTab, tabs,
            connected, missingCreds,
            statusDotClass, statusLabel,
            stations, stationsLoading, stationError, stationTimestamp, stationResponse,
            devices, devicesLoading, devicesError, devicesTimestamp, devicesResponse,
            loginResponse, loginTimestamp,
            stationMetrics,
            deviceFields, faultClass, faultStatus,
            fetchStations, fetchDevices, refresh
        };
    }
}).mount('#app');
