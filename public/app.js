'use strict';

const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {

        // ── State ─────────────────────────────────────────────────────────────
        const activeTab       = ref('power-station');
        const tabs = [
            { id: 'power-station', label: '⚡ Power Station' },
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

        // ── Computed ──────────────────────────────────────────────────────────
        const statusDotClass = computed(() => ({
            connected:    connected.value && missingCreds.value.length === 0,
            disconnected: !connected.value || missingCreds.value.length > 0
        }));

        const statusLabel = computed(() => {
            if (missingCreds.value.length > 0) return 'Missing credentials';
            return connected.value ? 'Connected' : 'Disconnected';
        });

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

        async function fetchStations() {
            stationsLoading.value = true;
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

        async function refresh() {
            await checkStatus();
            await fetchStations();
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
            loginResponse, loginTimestamp,
            stationMetrics,
            fetchStations, refresh
        };
    }
}).mount('#app');
