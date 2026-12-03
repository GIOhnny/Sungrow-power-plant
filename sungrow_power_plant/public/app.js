'use strict';

const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {

        // ── State ─────────────────────────────────────────────────────────────
        const activeTab       = ref(null);
        const tabs = [
            { id: 'power-station', label: '⚡ Power Station'        },
            { id: 'devices',       label: '🔌 Device List'          },
            { id: 'battery',       label: '🔋 Battery'              },
            { id: 'ess',           label: '🏭 Energy Storage System' },
            { id: 'commmodule',    label: '📡 Communication Module'  },
            { id: 'meter',         label: '🔢 Meter'                 },
        ];

        function openPanel(id) { activeTab.value = id; }
        function closePanel()  { activeTab.value = null; }

        // ── Image hotspot positioning ─────────────────────────────────────────
        // The image uses object-fit:contain so it gets letterboxed inside the
        // container.  We must compute the actual rendered image rect and express
        // hotspot positions as % of THAT rect, then convert to px for placement.
        //
        // IMG_W / IMG_H = native image dimensions
        const IMG_W = 1536, IMG_H = 1024;

        // Hotspot definitions: [id, x%, y%, w%, h%] — % of native image size
        // Pixel coords provided (top-left → bottom-right on 1536×1024):
        //   Power Station       (38,830)–(281,967)
        //   Device List        (296,830)–(522,967)
        //   Battery            (537,830)–(756,967)
        //   Energy Storage     (770,830)–(998,967)
        //   Communication Mod (1012,830)–(1258,967)
        //   Meter             (1272,830)–(1501,967)
        //
        // Formula: x% = x1/1536*100, y% = y1/1024*100,
        //          w% = (x2-x1)/1536*100, h% = (y2-y1)/1024*100
        const HOTSPOT_DEFS = [
            // id                x%      y%      w%      h%
            ['power-station',   2.47,  81.05,  15.82,  13.38],
            ['devices',        19.27,  81.05,  14.71,  13.38],
            ['battery',        34.96,  81.05,  14.26,  13.38],
            ['ess',            50.13,  81.05,  14.84,  13.38],
            ['commmodule',     65.89,  81.05,  16.02,  13.38],
            ['meter',          82.81,  81.05,  14.91,  13.38],
        ];

        // Overlay value definitions: [id, x%, y%, w%, h%] — % of native image (1536×1024)
        // Pixel coords (top-left → bottom-right on 1536×1024):
        //   weather          (153,750)–(340,803)   Open-Meteo, geocoded from station location
        //   energyToday      (492,750)–(702,803)   stations[0].today_energy
        //   feedIn           (869,750)–(1063,803)  ESS point 13122 Feed-in Energy Today
        //   energyPurchased (1236,750)–(1471,803)  ESS point 13147 Energy Purchased Today
        //   loadPower        (500,590)–(670,650)   ESS point 13119 Load Power
        //   feedInPower      (394,328)–(495,367)   ESS point 13121 Feed-in Power
        //   string1          (560,200)–(690,245)   ESS MPPT1 V×I (points 13001, 13002)
        //   string2          (805,200)–(950,245)   ESS MPPT2 V×I (points 13105, 13106)
        //   battDischarge   (1010,280)–(1130,330)  ESS point 13150 Battery Discharging Power
        //   battCharge      (1160,280)–(1280,330)  ESS point 13126 Battery Charging Power
        //   battLevel       (1325,160)–(1475,215)  ESS point 13141 Battery Level (SOC)
        //   gridPurchase     (355,380)–(458,415)   ESS point 13149 Purchased Power (grid draw)
        //   evCharger       (1020,520)–(1100,545)  EV Charger point 33708 Charging Power
        const OVERLAY_DEFS = [
          // id                   x%      y%      w%      h%
          ["weather", 9.96, 73.24, 12.17, 5.18],
          ["energyToday", 32.03, 73.24, 13.67, 5.18],
          ["feedIn", 56.58, 73.24, 12.63, 5.18],
          ["energyPurchased", 80.47, 73.24, 15.3, 5.18],
          ["loadPower", 32.55, 57.62, 11.07, 5.86],
          ["feedInPower", 23.69, 32.03, 9.5, 3.81],
          ["string1", 35.44, 19.53, 10.5, 4.39],
          ["string2", 51.38, 19.53, 11.5, 4.39],
          ["battDischarge", 65.76, 27.34, 7.81, 4.88],
          ["battCharge", 75.52, 27.34, 7.81, 4.88],
          ["battLevel", 86.26, 15.63, 9.77, 5.37],
          ["gridPurchase", 23.11, 37.11, 6.71, 3.42],
          ["evCharger", 66.41, 50.78, 5.21, 2.44],
        ];

        // Reactive computed style objects for each hotspot
        const imgRect  = ref({ left:0, top:0, width:1, height:1 });

        function recalcImgRect() {
            const el = document.querySelector('.home-bg');
            if (!el) return;
            const cont = el.parentElement.getBoundingClientRect();
            // Reproduce object-fit:contain math
            const contW = cont.width, contH = cont.height;
            const scale = Math.min(contW / IMG_W, contH / IMG_H);
            const rW = IMG_W * scale, rH = IMG_H * scale;
            imgRect.value = {
                left:   (contW - rW) / 2,
                top:    (contH - rH) / 2,
                width:  rW,
                height: rH,
            };
        }

        function hotspotStyle(def) {
            const [, xp, yp, wp, hp] = def;
            const r = imgRect.value;
            return {
                left:   (r.left   + r.width  * xp / 100) + 'px',
                top:    (r.top    + r.height * yp / 100) + 'px',
                width:  (r.width  * wp / 100) + 'px',
                height: (r.height * hp / 100) + 'px',
            };
        }

        // Same calculation, reused for overlay labels
        function overlayStyle(def) { return hotspotStyle(def); }

        // Position the overlay bar flush with the left edge of the rendered image
        const overlayBarStyle = computed(() => ({
            left: (imgRect.value.left + 12) + 'px',
            top:  (imgRect.value.top  + 12) + 'px',
        }));

        // ── Calibration helpers ───────────────────────────────────────────────
        const calibMode     = ref(false);
        const calibX        = ref(0);
        const calibY        = ref(0);
        const coordsVisible = ref(false);

        function trackCoords(e) {
            const r = imgRect.value;
            const rect = e.currentTarget.getBoundingClientRect();
            const px = e.clientX - rect.left - r.left;
            const py = e.clientY - rect.top  - r.top;
            calibX.value = (px / r.width  * 100).toFixed(2);
            calibY.value = (py / r.height * 100).toFixed(2);
            coordsVisible.value = true;
        }

        const currentTabLabel = computed(() => tabs.find(t => t.id === activeTab.value)?.label ?? '');

        const activeLoading = computed(() => {
            switch (activeTab.value) {
                case 'power-station': return stationsLoading.value || psDetailLoading.value;
                case 'devices':       return devicesLoading.value;
                case 'battery':       return battLoading.value;
                case 'ess':           return essLoading.value;
                case 'commmodule':    return commLoading.value;
                case 'meter':         return meterLoading.value;
                default:              return false;
            }
        });

        const activeTimestamp = computed(() => {
            switch (activeTab.value) {
                case 'power-station': return stationTimestamp.value;
                case 'devices':       return devicesTimestamp.value;
                case 'battery':       return battTimestamp.value;
                case 'ess':           return essTimestamp.value;
                case 'commmodule':    return commTimestamp.value;
                case 'meter':         return meterTimestamp.value;
                default:              return '';
            }
        });

        function refreshActive() {
            switch (activeTab.value) {
                case 'power-station': return Promise.all([fetchStations(), fetchPowerStationDetail()]);
                case 'devices':       return fetchDevices();
                case 'battery':       return fetchBattery();
                case 'ess':           return fetchEss();
                case 'commmodule':    return fetchCommModule();
                case 'meter':         return fetchMeter();
                default:              return refresh();
            }
        }

        const connected       = ref(false);
        const missingCreds    = ref([]);

        const stations        = ref([]);
        const stationsLoading = ref(false);
        const stationError    = ref('');
        const stationTimestamp= ref('');

        // ── Devices state ─────────────────────────────────────────────────────
        const devices          = ref([]);
        const devicesLoading   = ref(false);
        const devicesError     = ref('');
        const devicesTimestamp = ref('');

        // ── Power Station Detail (getPowerStationDetail) state ────────────────
        // SN of the Meter (device_type 7) communication module — used as the
        // "sn" parameter for getPowerStationDetail.
        const meterSerialNumber = ref('');
        const psDetail          = ref(null);
        const psDetailLoading   = ref(false);
        const psDetailError     = ref('');
        const psDetailTimestamp = ref('');

        // ── ESS (Energy Storage System) state ────────────────────────────────
        const essMetrics   = ref([]);
        const essLoading   = ref(false);
        const essError     = ref('');
        const essTimestamp = ref('');
        const essStatus    = ref('');

        // ── Battery (device_type 43) state ────────────────────────────────────
        const battMetrics   = ref([]);
        const battLoading   = ref(false);
        const battError     = ref('');
        const battTimestamp = ref('');

        const BATTERY_DEVICE_POINTS = {
            '58601': { label: 'Battery Voltage',                    unit: 'V'  },
            '58602': { label: 'Battery Current',                    unit: 'A'  },
            '58603': { label: 'Battery Temperature',                unit: '℃' },
            '58604': { label: 'Battery Level (SOC)',                unit: '%'  },
            '58605': { label: 'Battery Health (SOH)',               unit: '%'  },
            '58606': { label: 'Total Battery Charging Energy',      unit: 'Wh' },
            '58607': { label: 'Total Battery Discharging Energy',   unit: 'Wh' },
            '58608': { label: 'Battery Operation Status',           unit: ''   },
            '58609': { label: 'Standard Health Status',             unit: ''   },
            '58610': { label: 'Max. Voltage of Cell',               unit: 'mV' },
            '58611': { label: 'Position of Max-Voltage Cell',       unit: ''   },
            '58612': { label: 'Min. Voltage of Cell',               unit: 'mV' },
            '58613': { label: 'Position of Min-Voltage Cell',       unit: ''   },
            '58614': { label: 'Max. Temperature of Module',         unit: '℃' },
            '58615': { label: 'Max. Temperature Position of Module',unit: ''   },
            '58616': { label: 'Min. Temperature of Module',         unit: '℃' },
            '58617': { label: 'Min. Temperature Position of Module',unit: ''   },
            '58618': { label: 'Max. Cell Voltage of Module 1',      unit: 'mV' },
            '58619': { label: 'Max. Cell Voltage of Module 2',      unit: 'mV' },
            '58620': { label: 'Max. Cell Voltage of Module 3',      unit: 'mV' },
            '58621': { label: 'Max. Cell Voltage of Module 4',      unit: 'mV' },
            '58622': { label: 'Max. Cell Voltage of Module 5',      unit: 'mV' },
            '58623': { label: 'Max. Cell Voltage of Module 6',      unit: 'mV' },
            '58624': { label: 'Max. Cell Voltage of Module 7',      unit: 'mV' },
            '58625': { label: 'Max. Cell Voltage of Module 8',      unit: 'mV' },
            '58626': { label: 'Min. Cell Voltage of Module 1',      unit: 'mV' },
            '58627': { label: 'Min. Cell Voltage of Module 2',      unit: 'mV' },
            '58628': { label: 'Min. Cell Voltage of Module 3',      unit: 'mV' },
            '58629': { label: 'Min. Cell Voltage of Module 4',      unit: 'mV' },
            '58630': { label: 'Min. Cell Voltage of Module 5',      unit: 'mV' },
            '58631': { label: 'Min. Cell Voltage of Module 6',      unit: 'mV' },
            '58632': { label: 'Min. Cell Voltage of Module 7',      unit: 'mV' },
            '58633': { label: 'Min. Cell Voltage of Module 8',      unit: 'mV' },
            '58635': { label: 'DC Contactor Status',                unit: ''   },
            '58636': { label: 'Fault Module ID',                    unit: ''   },
        };

        const BATTERY_OP_STATUS = {
            0: 'Unplugged', 1: 'Standby', 2: 'Run', 3: 'Fault',
            4: 'Shutdown',  5: 'Upgrade', 6: 'Correction', 7: 'Test'
        };
        function decodeBattOpStatus(val) {
            if (val == null || val === '') return '—';
            const n = Number(val);
            return BATTERY_OP_STATUS[n] ?? `Code ${val}`;
        }

        const BATTERY_GROUPS = [
            {
                title: '🔋 General',
                ids: ['58601','58602','58603','58604','58605','58606','58607','58608','58609','58635','58636']
            },
            {
                title: '🌡️ Cell Temperatures',
                ids: ['58614','58615','58616','58617']
            },
            {
                title: '⚡ Cell Voltages — Max',
                ids: ['58610','58611','58618','58619','58620','58621','58622','58623','58624','58625']
            },
            {
                title: '⚡ Cell Voltages — Min',
                ids: ['58612','58613','58626','58627','58628','58629','58630','58631','58632','58633']
            },
        ];

        // point_id → { label, unit }
        const ESS_POINTS = {
            '13146': { label: 'Operating Status',              unit: '' },
            '13141': { label: 'Battery Level (SOC)',           unit: '%' },
            '13142': { label: 'Battery Health (SOH)',          unit: '%' },
            '13143': { label: 'Battery Temperature',          unit: '℃' },
            '13138': { label: 'Battery Voltage',               unit: 'V' },
            '13139': { label: 'Battery Current',               unit: 'A' },
            '13140': { label: 'Battery Capacity',              unit: 'Wh' },
            '13126': { label: 'Battery Charging Power',        unit: 'W' },
            '13150': { label: 'Battery Discharging Power',     unit: 'W' },
            '13028': { label: 'Battery Charging Energy Today', unit: 'Wh' },
            '13029': { label: 'Battery Discharging Energy Today', unit: 'Wh' },
            '13034': { label: 'Total Battery Charging Energy', unit: 'Wh' },
            '13035': { label: 'Total Battery Discharging Energy', unit: 'Wh' },
            '13162': { label: 'Max. Charging Current (BMS)',   unit: 'A' },
            '13163': { label: 'Max. Discharging Current (BMS)',unit: 'A' },
            '13011': { label: 'Active Power',                  unit: 'W' },
            '13012': { label: 'Total Reactive Power',          unit: 'var' },
            '13003': { label: 'Total DC Power',                unit: 'W' },
            '13013': { label: 'Total Power Factor',            unit: '' },
            '13007': { label: 'Grid Frequency',                unit: 'Hz' },
            '13157': { label: 'Phase A Voltage',               unit: 'V' },
            '13008': { label: 'Phase A Current',               unit: 'A' },
            '18068': { label: 'Total Backup Power',            unit: 'W' },
            '18062': { label: 'Phase A Backup Current',        unit: 'A' },
            '18065': { label: 'Phase A Backup Power',          unit: 'W' },
            '13119': { label: 'Load Power',                    unit: 'W' },
            '13130': { label: 'Total Load Consumption',        unit: 'Wh' },
            '13199': { label: 'Daily Load Consumption',        unit: 'Wh' },
            '13121': { label: 'Feed-in Power',                 unit: 'W' },
            '13122': { label: 'Feed-in Energy Today',          unit: 'Wh' },
            '13125': { label: 'Total Feed-in Energy',          unit: 'Wh' },
            '13149': { label: 'Purchased Power',               unit: 'W' },
            '13147': { label: 'Energy Purchased Today',        unit: 'Wh' },
            '13148': { label: 'Total Purchased Energy',        unit: 'Wh' },
            '13112': { label: 'Daily PV Yield',                unit: 'Wh' },
            '13134': { label: 'Total PV Yield',                unit: 'Wh' },
            '13172': { label: 'Daily Self-Sufficiency Rate',   unit: '' },
            '13144': { label: 'Daily Self-consumption Rate',   unit: '' },
            '13160': { label: 'Array Insulation Resistance',   unit: 'kΩ' },
            '13161': { label: 'Bus Voltage',                   unit: 'V' },
            '13001': { label: 'MPPT1 Voltage',                 unit: 'V' },
            '13002': { label: 'MPPT1 Current',                 unit: 'A' },
            '13105': { label: 'MPPT2 Voltage',                 unit: 'V' },
            '13106': { label: 'MPPT2 Current',                 unit: 'A' },
            '13019': { label: 'Internal Air Temperature',      unit: '℃' },
            '13173': { label: 'Feed-in Energy Today (PV)',     unit: 'Wh' },
            '13175': { label: 'Total Feed-in Energy (PV)',     unit: 'Wh' },
            '13174': { label: 'Daily Battery Charging from PV',unit: 'Wh' },
            '13176': { label: 'Total Battery Charging from PV',unit: 'Wh' },
            '13137': { label: 'Total Load Energy from PV',     unit: 'Wh' },
            '13116': { label: 'Daily Direct Energy Consumption',unit: 'Wh' },
            '13018': { label: 'Total Apparent Power',          unit: 'VA' },
            '13187': { label: 'AC Voltage',                    unit: 'V' },
            '13188': { label: 'AC Current',                    unit: 'A' },
            '18095': { label: 'Ch2 Phase C Feed-in Energy',    unit: 'Wh' },
        };

        const ESS_GROUPS = [
            {
                title: '🔋 Battery',
                ids: ['13141','13142','13143','13138','13139','13140','13126','13150','13028','13029','13034','13035','13162','13163','13174','13176']
            },
            {
                title: '⚡ Inverter',
                ids: ['13146','13011','13003','13013','13007','13157','13008','13019','13160','13161','13187','13188','13001','13002','13105','13106','13018']
            },
            {
                title: '🏠 Load & Grid',
                ids: ['13119','13130','13199','13137','13116','13121','13122','13125','13149','13147','13148','13172','13144','13173','13175','18068','18065','18062','18095']
            },
        ];

        // Decode the operating status bitmask/code to a human-readable string
        const OPERATING_STATUS_MAP = {
            0:     'Grid-connected operation',
            1:     'Shut down',
            2:     'Awaiting startup',
            4:     'Emergency stop',
            8:     'Standby',
            16:    'Initial standby',
            32:    'Starting up',
            64:    'Grid-connected, operating normally',
            65:    'Off-grid DC charging',
            20:    'Microgrid operation',
            128:   'Derated running',
            256:   'Operation fault',
            512:   'Update failed',
            1024:  'Maintenance mode',
            2048:  'Forced mode',
            4096:  'Off-grid',
            4608:  'Initial standby',
            4864:  'Awaiting startup',
            5120:  'Standby',
            5376:  'Emergency stop',
            5632:  'Starting up',
            5888:  'AFCI self-test',
            6400:  'Security mode',
            8192:  'Open loop',
            9472:  'LCD/DSP comm. fault',
            9473:  'Restarting',
            16384: 'Energy dispatch mode',
            16385: 'Emergency charging mode',
            16435: 'Low insulation resistance',
            16439: 'Insulation board anomaly',
            20992: 'Shutting down',
            21760: 'Shut down due to faults',
            32768: 'Shut down',
            33024: 'Derated running',
            33280: 'Dispatched running',
            33792: 'Anti-PID running',
            37120: 'Running with alarm',
            4369:  'Uninitialized',
        };

        function decodeOperatingStatus(val) {
            if (val == null || val === '') return '—';
            const num = Number(val);
            return OPERATING_STATUS_MAP[num] ?? `Code ${val}`;
        }

        // ── Communication Module (device_type 22) state ───────────────────────
        const commMetrics   = ref([]);
        const commLoading   = ref(false);
        const commError     = ref('');
        const commTimestamp = ref('');

        const COMM_POINTS = {
            '23001': { label: 'Wireless Signal Strength', unit: ''   },
            '23014': { label: 'WLAN Signal Strength',     unit: 'dB' },
            '23008': { label: 'Card ID',                  unit: ''   },
        };
        const COMM_POINT_IDS = ['23001', '23014', '23008'];

        // ── Meter state & constants ───────────────────────────────────────────
        const meterMetrics   = ref([]);
        const meterLoading   = ref(false);
        const meterError     = ref('');
        const meterTimestamp = ref('');

        const METER_POINTS = {
            // Real-time measurements
            '8000': { label: 'Phase A Voltage',                unit: 'V'    },
            '8001': { label: 'Phase B Voltage',                unit: 'V'    },
            '8002': { label: 'Phase C Voltage',                unit: 'V'    },
            '8003': { label: 'A-B Line Voltage',               unit: 'V'    },
            '8004': { label: 'B-C Line Voltage',               unit: 'V'    },
            '8005': { label: 'C-A Line Voltage',               unit: 'V'    },
            '8006': { label: 'Phase A Current',                unit: 'A'    },
            '8007': { label: 'Phase B Current',                unit: 'A'    },
            '8008': { label: 'Phase C Current',                unit: 'A'    },
            '8064': { label: 'Frequency',                      unit: 'Hz'   },
            '8018': { label: 'Active Power',                   unit: 'W'    },
            '8022': { label: 'Reactive Power',                 unit: 'var'  },
            '8014': { label: 'Power Factor',                   unit: ''     },
            '8026': { label: 'Apparent Power',                 unit: 'VA'   },
            '8076': { label: 'Phase A Active Power',           unit: 'W'    },
            '8077': { label: 'Phase B Active Power',           unit: 'W'    },
            '8078': { label: 'Phase C Active Power',           unit: 'W'    },
            // Energy totals
            '8030': { label: 'Forward Active Energy',          unit: 'Wh'   },
            '8031': { label: 'Reverse Active Energy',          unit: 'Wh'   },
            '8062': { label: 'Daily Forward Active Energy',    unit: 'Wh'   },
            '8063': { label: 'Daily Reverse Active Energy',    unit: 'Wh'   },
            '8032': { label: 'Forward Reactive Energy',        unit: 'varh' },
            '8033': { label: 'Reverse Reactive Energy',        unit: 'varh' },
            '8084': { label: 'Daily Direct Power Consumption', unit: 'Wh'   },
            '8085': { label: 'Total Direct Power Consumption', unit: 'Wh'   },
            // Time-of-use bands
            '8034': { label: 'Peak Forward Active Energy',     unit: 'Wh'   },
            '8035': { label: 'Peak Reverse Active Energy',     unit: 'Wh'   },
            '8036': { label: 'Peak Forward Reactive Energy',   unit: 'Wh'   },
            '8037': { label: 'Peak Reverse Reactive Energy',   unit: 'Wh'   },
            '8038': { label: 'Valley Forward Active Energy',   unit: 'Wh'   },
            '8039': { label: 'Valley Reverse Active Energy',   unit: 'Wh'   },
            '8040': { label: 'Valley Forward Reactive Energy', unit: 'Wh'   },
            '8041': { label: 'Valley Reverse Reactive Energy', unit: 'Wh'   },
            '8042': { label: 'Flat Forward Active Energy',     unit: 'Wh'   },
            '8043': { label: 'Flat Reverse Active Energy',     unit: 'Wh'   },
            '8044': { label: 'Flat Forward Reactive Energy',   unit: 'Wh'   },
            '8045': { label: 'Flat Reverse Reactive Energy',   unit: 'Wh'   },
            '8058': { label: 'Wave Forward Active Energy',     unit: 'Wh'   },
            '8059': { label: 'Wave Reverse Active Energy',     unit: 'Wh'   },
            '8060': { label: 'Wave Forward Reactive Energy',   unit: 'Wh'   },
            '8061': { label: 'Wave Reverse Reactive Energy',   unit: 'Wh'   },
        };

        const METER_GROUPS = [
            {
                title: '⚡ Real-time',
                ids: ['8000','8001','8002','8003','8004','8005','8006','8007','8008','8064','8018','8022','8014','8026','8076','8077','8078']
            },
            {
                title: '📊 Energy Totals',
                ids: ['8030','8031','8062','8063','8032','8033','8084','8085']
            },
            {
                title: '🕐 Time-of-use',
                ids: ['8034','8035','8036','8037','8038','8039','8040','8041','8042','8043','8044','8045','8058','8059','8060','8061']
            },
        ];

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
        // Returns grouped { title, items[] } structure (same shape as battMetrics/essMetrics)
        function deviceGroups(d) {
            const fw = d.firmware_version_info ?? {};
            const fwLabels = {
                m_version:      'Comm. Software',
                system_version: 'Comm. Hardware',
                lcd_version:    'ARM Software',
                mdsp_version:   'MDSP',
                sdsp_version:   'SDSP',
                pvd_version:    'String Monitor',
                bat_version:    'BMS Unit',
                cpld_version:   'CPLD',
                temp_version:   'Temp Board',
            };
            const fwItems = Object.entries(fwLabels)
                .filter(([k]) => fw[k])
                .map(([k, lbl]) => ({ label: lbl, value: fw[k] }));

            const groups = [
                {
                    title: '📋 Identity',
                    items: [
                        { label: 'Name',          value: d.device_name           ?? '—' },
                        { label: 'Type',          value: d.type_name             ?? '—' },
                        { label: 'Model',         value: d.device_model_code     ?? '—' },
                        { label: 'Manufacturer',  value: d.factory_name          ?? '—' },
                        { label: 'Serial No.',    value: d.device_sn             ?? '—' },
                        { label: 'Comm. SN',      value: d.communication_dev_sn  ?? '—' },
                    ]
                },
                {
                    title: '🔗 System',
                    items: [
                        { label: 'Device Type',   value: d.device_type  ?? '—' },
                        { label: 'Channel ID',    value: d.chnnl_id     ?? '—' },
                        { label: 'Device Code',   value: d.device_code  ?? '—' },
                        { label: 'Plant ID',      value: d.ps_id        ?? '—' },
                        { label: 'ps_key',        value: d.ps_key       ?? '—' },
                        { label: 'UUID',          value: d.uuid         ?? '—' },
                    ]
                },
                {
                    title: '📊 Status',
                    items: [
                        { label: 'Fault',        value: faultStatus(d.dev_fault_status) },
                        { label: 'Deploy',       value: deployStatus(d.dev_status) },
                        { label: 'Claim',        value: claimStatus(d.rel_state) },
                        { label: 'Commissioned', value: d.rel_time ?? '—' },
                    ]
                },
            ];
            if (fwItems.length > 0) {
                groups.push({ title: '💾 Firmware', items: fwItems });
            }
            return groups;
        }

        // Format Wh/varh values as kWh/kvarh when value > 100
        function formatEnergy(raw, unit) {
            const num = parseFloat(raw);
            if (!isNaN(num) && (unit === 'Wh' || unit === 'varh' || unit === 'kWh' || unit === 'kvarh')) {
                // Normalise everything to Wh / varh first
                const isVar  = unit === 'varh' || unit === 'kvarh';
                const wh     = (unit === 'kWh' || unit === 'kvarh') ? num * 1000 : num;
                const absWh  = Math.abs(wh);

                if (absWh > 1_000_000) {
                    // > 1 000 000 Wh → MWh
                    const mUnit = isVar ? 'Mvarh' : 'MWh';
                    return `${(wh / 1_000_000).toFixed(2)} ${mUnit}`;
                } else if (absWh > 100) {
                    // > 100 Wh → kWh
                    const kUnit = isVar ? 'kvarh' : 'kWh';
                    return `${(wh / 1000).toFixed(2)} ${kUnit}`;
                }
            }
            return `${raw} ${unit}`;
        }

        // Badge colour for fault status
        function faultClass(val) {
            return val === 1 ? 'badge-fault' : val === 2 ? 'badge-warn' : 'badge-ok';
        }

        // ── Fault / grid helpers ──────────────────────────────────────────────
        const faultLabel = { 1: '🔴 Fault', 2: '⚠️ Alarm', 3: '✅ Normal' };

        // Plant Construction Status (getPowerStationDetail.build_status)
        const BUILD_STATUS_MAP = {
            0: 'Not Started', 1: 'Under Construction', 2: 'Connected',
            3: 'Planned',     4: 'Not Connected',
        };

        // Grid Connection Type (getPowerStationDetail.connect_type)
        const CONNECT_TYPE_MAP = {
            1: 'Full Grid',
            2: 'Self-Generated & Self-Used (Surplus Power)',
            3: 'Self-Generated & Self-Used (No Feed Network)',
            4: 'Off-Grid',
        };

        // Plant Type (getPowerStationDetail.ps_type)
        const PS_TYPE_MAP = {
            1: 'Utility Plant', 3: 'Distributed PV Plant', 4: 'Residential PV Plant',
            5: 'Residential Energy Storage Plant', 6: 'Village Plant',
            7: 'Distributed Energy Storage Plant', 8: 'Poverty Alleviation Plant',
            9: 'Wind Power Plant', 12: 'C&I Energy Storage Plant',
        };

        // Sharing Type (getPowerStationDetail.share_type)
        const SHARE_TYPE_MAP = {
            '0': 'Not Shared (My Plant)', '1': 'Shared (View Only)', '2': 'Shared (Management)',
        };

        // Sharing User Type (getPowerStationDetail.share_user_type)
        const SHARE_USER_TYPE_MAP = { '1': 'Owner', '2': 'Installer' };

        // Currency / tariff unit name translations (param_income_unit_name)
        const CURRENCY_UNIT_MAP = {
            '新列伊': 'RON',
        };

        // Format a Wp value as kWp when >= 1000
        function formatWp(raw) {
            if (raw === undefined || raw === null || raw === '') return null;
            const n = parseFloat(raw);
            if (isNaN(n)) return null;
            if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(2)} kWp`;
            return `${n} Wp`;
        }

        // Returns grouped { title, items[] } structure (same shape as essMetrics)
        function stationGroups(s) {
            const groups = [
                {
                    title: '⚡ Live Power',
                    items: [
                        { label: 'Current Power',  value: s.curr_power?.value    != null ? `${s.curr_power.value} W`    : '—' },
                        { label: "Today's Energy", value: s.today_energy?.value  != null ? `${s.today_energy.value} kWh`: '—' },
                        { label: 'Total Energy',   value: s.total_energy?.value  != null ? `${s.total_energy.value} kWh`: '—' },
                    ]
                },
                {
                    title: '🏭 Plant Info',
                    items: [
                        { label: 'Location',   value: s.ps_location  ?? '—' },
                        { label: 'Capacity',   value: s.total_capcity?.value != null ? `${s.total_capcity.value} ${s.total_capcity.unit}` : '—' },
                        { label: 'Installed',  value: s.install_date?.split(' ')[0] ?? '—' },
                        { label: 'Plant ID',   value: s.ps_id        ?? '—' },
                    ]
                },
                {
                    title: '📊 Status',
                    items: [
                        { label: 'Fault Status', value: faultLabel[s.ps_fault_status] ?? '—' },
                        { label: 'Grid',         value: s.grid_connection_status === 1 ? '🔌 Grid-connected' : '🔌 Not grid-connected' },
                        { label: 'Total Income', value: s.total_income?.value != null ? `${s.total_income.value} CNY` : '—' },
                    ]
                },
            ];

            // ── Extra fields from getPowerStationDetail ─────────────────────────
            const d = psDetail.value;
            if (d) {
                const plantInfo = groups[1];
                plantInfo.items.push(
                    { label: 'ps_key',    value: d.ps_key                ?? '—' },
                    { label: 'Plant Type', value: PS_TYPE_MAP[d.ps_type] ?? d.ps_type_name ?? '—' },
                    { label: 'Time Zone', value: d.ps_current_time_zone  ?? '—' },
                );
                if (d.description) {
                    plantInfo.items.push({ label: 'Description', value: d.description });
                }

                const status = groups[2];
                status.items.push(
                    { label: 'Plant Status',    value: d.ps_status === 1 ? '🟢 Online' : '🔴 Offline' },
                    { label: 'Grid Connection', value: CONNECT_TYPE_MAP[d.connect_type] ?? '—' },
                    { label: 'Build Status',    value: BUILD_STATUS_MAP[d.build_status] ?? '—' },
                    { label: 'Alarms',          value: String(d.alarm_count ?? 0) },
                    { label: 'Faults',          value: String(d.fault_count ?? 0) },
                );

                groups.push({
                    title: '🔧 Design Capacity',
                    items: [
                        { label: 'PV Capacity',      value: formatWp(d.design_capacity) ?? '—' },
                        { label: 'Battery Capacity', value: d.design_capacity_battery != null ? formatEnergy(d.design_capacity_battery, 'Wh') : '—' },
                        { label: 'PCS Capacity',     value: formatWp(d.design_capacity_pcs) ?? '—' },
                    ]
                });

                const unit = CURRENCY_UNIT_MAP[d.param_income_unit_name] ?? d.param_income_unit_name ?? '';
                groups.push({
                    title: '💰 Tariff',
                    items: [
                        { label: 'Price / kWh', value: d.ps_price_kwh != null ? `${d.ps_price_kwh} ${unit}`.trim() : '—' },
                        { label: 'Price / Wh',  value: d.ps_price     != null ? `${d.ps_price} ${unit}`.trim()     : '—' },
                    ]
                });

                groups.push({
                    title: '👤 Owner & Sharing',
                    items: [
                        { label: 'Owner Email',  value: d.email          ?? '—' },
                        { label: 'Owner Mobile', value: d.user_moble_tel ?? '—' },
                        { label: 'Sharing',      value: SHARE_TYPE_MAP[d.share_type] ?? '—' },
                        { label: 'Shared By',    value: SHARE_USER_TYPE_MAP[d.share_user_type] ?? d.share_user_type ?? '—' },
                    ]
                });

                if (d.ps_remarks) {
                    const remarkItems = Object.entries(d.ps_remarks)
                        .filter(([, v]) => v)
                        .map(([k, v]) => ({ label: `Remark ${k.replace('remark', '')}`, value: v }));
                    if (remarkItems.length > 0) {
                        groups.push({ title: '📝 Remarks', items: remarkItems });
                    }
                }

                if (Array.isArray(d.communication_dev_detail_list) && d.communication_dev_detail_list.length > 0) {
                    groups.push({
                        title: '📡 Communication Devices',
                        items: d.communication_dev_detail_list.map(dev => ({
                            label: dev.sn,
                            value: dev.is_enable === 1 ? '✅ Enabled' : '⛔ Disabled'
                        }))
                    });
                }
            }

            return groups;
        }

        // ── Base URL — works both direct and behind HA Ingress prefix ─────────
        const BASE = window.location.pathname.replace(/\/[^/]*$/, '');

        // ── Overlay state ─────────────────────────────────────────────────────
        // Raw ESS and EV Charger point maps, updated every time fetchEss() / fetchEvCharger() run
        const essPointMap       = ref({});
        const evChargerPointMap = ref({});

        // Weather state (from Open-Meteo, no API key needed)
        const weatherIcon  = ref('');
        const weatherTemp  = ref('');

        // WMO weather interpretation codes → emoji
        const WMO_ICONS = {
            0:'☀️', 1:'🌤️', 2:'⛅', 3:'☁️',
            45:'🌫️', 48:'🌫️',
            51:'🌦️', 53:'🌦️', 55:'🌧️',
            61:'🌧️', 63:'🌧️', 65:'🌧️',
            71:'❄️', 73:'❄️', 75:'❄️', 77:'❄️',
            80:'🌦️', 81:'🌦️', 82:'🌧️',
            85:'🌨️', 86:'🌨️',
            95:'⛈️', 96:'⛈️', 99:'⛈️',
        };

        async function fetchWeather(lat, lon) {
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weathercode&timezone=auto`;
                const res  = await fetch(url);
                const data = await res.json();
                const code  = data?.current?.weathercode;
                const temp  = data?.current?.temperature_2m;
                weatherIcon.value = WMO_ICONS[code] ?? '🌡️';
                weatherTemp.value = temp != null ? `${Math.round(temp)}°C` : '';
            } catch (_) {
                weatherIcon.value = '🌡️';
                weatherTemp.value = '';
            }
        }

        // Derive all overlay texts from reactive state
        function formatW(rawVal) {
            if (rawVal === undefined || rawVal === null || rawVal === '') return null;
            const n = parseFloat(rawVal);
            if (isNaN(n)) return null;
            if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(2)} kW`;
            return `${Math.round(n)} W`;
        }
        function formatWh(rawVal) {
            if (rawVal === undefined || rawVal === null || rawVal === '') return null;
            const n = parseFloat(rawVal);
            if (isNaN(n)) return null;
            if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(2)} MWh`;
            if (Math.abs(n) >= 1000)    return `${(n / 1000).toFixed(2)} kWh`;
            return `${Math.round(n)} Wh`;
        }
        function formatPct(rawVal) {
            if (rawVal === undefined || rawVal === null || rawVal === '') return null;
            const n = parseFloat(rawVal);
            if (isNaN(n)) return null;
            return `${(n * 100).toFixed(1)} %`;
        }

        const overlayValues = computed(() => {
            const pm = essPointMap.value;
            const s0 = stations.value[0];

            // MPPT strings: V × I (points 13001/13002, 13105/13106)
            const str1 = (pm['13001'] != null && pm['13002'] != null)
                ? formatW(parseFloat(pm['13001']) * parseFloat(pm['13002']))
                : null;
            const str2 = (pm['13105'] != null && pm['13106'] != null)
                ? formatW(parseFloat(pm['13105']) * parseFloat(pm['13106']))
                : null;

            return {
                weather:         (weatherIcon.value && weatherTemp.value)
                                    ? `${weatherIcon.value} ${weatherTemp.value}` : null,
                energyToday:     s0?.today_energy?.value  != null
                                    ? `${s0.today_energy.value} kWh` : null,
                feedIn:          formatWh(pm['13122']),
                energyPurchased: formatWh(pm['13147']),
                loadPower:       formatW(pm['13119']),
                feedInPower:     formatW(pm['13121']),
                string1:         str1,
                string2:         str2,
                battDischarge:   formatW(pm['13150']),
                battCharge:      formatW(pm['13126']),
                battLevel:       formatPct(pm['13141']),
                // ESS point 13149 = Purchased Power (drawing from grid)
                // Only show when value > 0 (house is actually buying from grid)
                gridPurchase: (() => {
                    const v = pm['13149'];
                    if (v == null || v === '') return null;
                    const n = parseFloat(v);
                    if (isNaN(n) || n <= 0) return null;
                    return formatW(v);
                })(),
                evCharger:       formatW(evChargerPointMap.value['33708']),
            };
        });

        // ── API calls (via Express proxy) ─────────────────────────────────────
        async function checkStatus() {
            try {
                const res  = await fetch(`${BASE}/api/status`);
                const text = await res.text();
                let data;
                try {
                    data = JSON.parse(text);
                } catch (_) {
                    connected.value = false;
                    return;
                }
                connected.value    = data.connected;
                missingCreds.value = data.missing ?? [];
            } catch (err) {
                connected.value = false;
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
                    stationError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    stationError.value = data?.error ?? `HTTP ${res.status}`;
                } else {
                    stations.value         = data?.result_data?.pageList ?? [];
                    stationTimestamp.value = new Date().toLocaleTimeString();
                    // Trigger weather fetch from first station's coordinates
                    const s0 = stations.value[0];
                    if (s0) {
                        const lat = s0.latitude  ?? s0.lat;
                        const lon = s0.longitude ?? s0.lon ?? s0.lng;
                        if (lat != null && lon != null) {
                            fetchWeather(lat, lon);
                        }
                    }
                }
            } catch (err) {
                stationError.value = err.message;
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
                    devicesError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    devicesError.value = data?.error ?? `HTTP ${res.status}`;
                } else {
                    devices.value          = data?.result_data?.pageList ?? [];
                    devicesTimestamp.value = new Date().toLocaleTimeString();
                    // Locate the Meter device (device_type 7) and remember its
                    // communication module SN — used as "sn" for getPowerStationDetail
                    const meter = devices.value.find(d => Number(d.device_type) === 7);
                    meterSerialNumber.value = meter?.communication_dev_sn ?? '';
                }
            } catch (err) {
                devicesError.value = err.message;
            } finally {
                devicesLoading.value = false;
            }
        }

        // Calls getPowerStationDetail using the Meter's communication module SN.
        // Adds plant design-capacity, fault/alarm counts, tariff, owner and
        // sharing info to the Power Station panel.
        async function fetchPowerStationDetail() {
            if (!meterSerialNumber.value) return;
            psDetailLoading.value = true;
            psDetailError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/powerstation-detail?sn=${encodeURIComponent(meterSerialNumber.value)}`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    psDetailError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    psDetailError.value = data?.error ?? `HTTP ${res.status}`;
                    return;
                }
                if (data.result_code !== '1' && data.result_code !== 1) {
                    psDetailError.value = data.result_msg ?? `API error (code ${data.result_code})`;
                    return;
                }
                psDetail.value          = data?.result_data ?? null;
                psDetailTimestamp.value = new Date().toLocaleTimeString();
            } catch (err) {
                psDetailError.value = err.message;
            } finally {
                psDetailLoading.value = false;
            }
        }

        async function fetchBattery() {
            battLoading.value = true;
            battError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/battery`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    battError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    battError.value = data?.error ?? `HTTP ${res.status}`;
                    return;
                }
                if (data.result_code !== '1' && data.result_code !== 1) {
                    battError.value = data.result_msg ?? `API error (code ${data.result_code})`;
                    return;
                }
                const devicePoint = data?.result_data?.device_point_list?.[0]?.device_point ?? null;
                if (!devicePoint) {
                    battError.value = 'No device point data in response';
                    return;
                }
                // Build pointMap: "58601" → value
                const pointMap = {};
                for (const [key, val] of Object.entries(devicePoint)) {
                    if (/^p\d+$/.test(key)) pointMap[key.slice(1)] = String(val);
                }
                const PERCENT_IDS = new Set(['58604','58605']);
                battMetrics.value = BATTERY_GROUPS.map(group => ({
                    title: group.title,
                    items: group.ids
                        .filter(id => BATTERY_DEVICE_POINTS[id] && pointMap[id] !== undefined && pointMap[id] !== '')
                        .map(id => {
                            const { label, unit } = BATTERY_DEVICE_POINTS[id];
                            let value;
                            if (id === '58608') {
                                value = decodeBattOpStatus(pointMap[id]);
                            } else if (PERCENT_IDS.has(id)) {
                                const pct = parseFloat(pointMap[id]) * 100;
                                value = `${pct.toFixed(1)} %`;
                            } else if (unit) {
                                value = formatEnergy(pointMap[id], unit);
                            } else {
                                value = String(pointMap[id]);
                            }
                            return { label, value };
                        })
                })).filter(g => g.items.length > 0);
                battTimestamp.value = new Date().toLocaleTimeString();
            } catch (err) {
                battError.value = err.message;
            } finally {
                battLoading.value = false;
            }
        }

        async function fetchEss() {
            essLoading.value = true;
            essError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/ess`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    essError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    essError.value = data?.error ?? `HTTP ${res.status}`;
                    return;
                }
                if (data.result_code !== '1' && data.result_code !== 1) {
                    essError.value = data.result_msg ?? `API error (code ${data.result_code})`;
                    return;
                }
                const devicePoint = data?.result_data?.device_point_list?.[0]?.device_point ?? null;
                if (!devicePoint) {
                    essError.value = 'No device point data in response';
                    return;
                }
                const pointMap = {};
                for (const [key, val] of Object.entries(devicePoint)) {
                    if (/^p\d+$/.test(key)) pointMap[key.slice(1)] = String(val);
                }
                essStatus.value   = decodeOperatingStatus(pointMap['13146']);
                essPointMap.value = pointMap; // expose for overlay computed
                const PERCENT_IDS = new Set(['13141','13142','13172','13144']);
                // ESS point IDs whose unit is W and should be auto-converted to kW when > 1000 W
                const WATT_POWER_IDS = new Set(['13119','18068','18065','13011','13003']);
                essMetrics.value = ESS_GROUPS.map(group => ({
                    title: group.title,
                    items: group.ids
                        .filter(id => ESS_POINTS[id] && pointMap[id] !== undefined && pointMap[id] !== '')
                        .map(id => {
                            const { label, unit } = ESS_POINTS[id];
                            let raw = pointMap[id];
                            let value;
                            if (id === '13146') {
                                value = decodeOperatingStatus(raw);
                            } else if (PERCENT_IDS.has(id)) {
                                const pct = parseFloat(raw) * 100;
                                value = `${pct.toFixed(1)} %`;
                            } else if (WATT_POWER_IDS.has(id) && unit === 'W') {
                                value = formatW(raw) ?? `${raw} ${unit}`;
                            } else if (unit) {
                                value = formatEnergy(raw, unit);
                            } else {
                                value = String(raw);
                            }
                            return { label, value };
                        })
                })).filter(g => g.items.length > 0);
                essTimestamp.value = new Date().toLocaleTimeString();
            } catch (err) {
                essError.value = err.message;
            } finally {
                essLoading.value = false;
            }
        }

        async function fetchCommModule() {
            commLoading.value = true;
            commError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/commmodule`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    commError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    commError.value = data?.error ?? `HTTP ${res.status}`;
                    return;
                }
                if (data.result_code !== '1' && data.result_code !== 1) {
                    commError.value = data.result_msg ?? `API error (code ${data.result_code})`;
                    return;
                }
                const deviceItem  = data?.result_data?.device_point_list?.[0] ?? null;
                const devicePoint = deviceItem?.device_point ?? null;
                if (!devicePoint) {
                    commError.value = 'No device point data in response';
                    return;
                }
                const pointMap = {};
                for (const [key, val] of Object.entries(devicePoint)) {
                    if (/^p\d+$/.test(key)) pointMap[key.slice(1)] = String(val);
                }
                const metrics = [];
                // Add device metadata fields
                const meta = [
                    { key: 'device_name',          label: 'Device Name'      },
                    { key: 'device_sn',             label: 'Device SN'        },
                    { key: 'communication_dev_sn',  label: 'Communication SN' },
                    { key: 'ps_key',                label: 'ps_key'           },
                    { key: 'uuid',                  label: 'UUID'             },
                    { key: 'device_time',           label: 'Device Time'      },
                ];
                for (const { key, label } of meta) {
                    if (devicePoint[key] != null && devicePoint[key] !== '') {
                        metrics.push({ label, value: String(devicePoint[key]) });
                    }
                }
                // Add measured point values
                COMM_POINT_IDS
                    .filter(id => COMM_POINTS[id] && pointMap[id] !== undefined && pointMap[id] !== '')
                    .forEach(id => {
                        const { label, unit } = COMM_POINTS[id];
                        metrics.push({ label, value: unit ? `${pointMap[id]} ${unit}` : String(pointMap[id]) });
                    });
                commMetrics.value = metrics;
                commTimestamp.value = new Date().toLocaleTimeString();
            } catch (err) {
                commError.value = err.message;
            } finally {
                commLoading.value = false;
            }
        }

        async function fetchMeter() {
            meterLoading.value = true;
            meterError.value   = '';
            try {
                const res  = await fetch(`${BASE}/api/meter`);
                const text = await res.text();
                let data;
                try { data = JSON.parse(text); } catch (_) {
                    meterError.value = 'Server returned non-JSON response';
                    return;
                }
                if (!res.ok) {
                    meterError.value = data?.error ?? `HTTP ${res.status}`;
                    return;
                }
                if (data.result_code !== '1' && data.result_code !== 1) {
                    meterError.value = data.result_msg ?? `API error (code ${data.result_code})`;
                    return;
                }
                const devicePoint = data?.result_data?.device_point_list?.[0]?.device_point ?? null;
                if (!devicePoint) {
                    meterError.value = 'No device point data in response';
                    return;
                }
                // Build pointMap: "8000" → value
                const pointMap = {};
                for (const [key, val] of Object.entries(devicePoint)) {
                    if (/^p\d+$/.test(key)) pointMap[key.slice(1)] = String(val);
                }
                meterMetrics.value = METER_GROUPS.map(group => ({
                    title: group.title,
                    items: group.ids
                        .filter(id => METER_POINTS[id] && pointMap[id] !== undefined && pointMap[id] !== '')
                        .map(id => {
                            const { label, unit } = METER_POINTS[id];
                            const value = unit ? formatEnergy(pointMap[id], unit) : String(pointMap[id]);
                            return { label, value };
                        })
                })).filter(g => g.items.length > 0);
                meterTimestamp.value = new Date().toLocaleTimeString();
            } catch (err) {
                meterError.value = err.message;
            } finally {
                meterLoading.value = false;
            }
        }

        async function fetchEvCharger() {
            try {
                const res = await fetch(`${BASE}/api/evcharger`);
                if (!res.ok) return;
                const data = await res.json();
                if (data.result_code !== '1' && data.result_code !== 1) return;
                const devicePoint = data?.result_data?.device_point_list?.[0]?.device_point ?? null;
                if (!devicePoint) return;
                const pointMap = {};
                for (const [key, val] of Object.entries(devicePoint)) {
                    if (/^p\d+$/.test(key)) pointMap[key.slice(1)] = String(val);
                }
                evChargerPointMap.value = pointMap;
            } catch (_) { /* EV Charger optional */ }
        }

        async function refresh() {
            await checkStatus();
            await fetchStations();
            await fetchDevices();
            await fetchPowerStationDetail();
            await fetchBattery();
            await fetchEss();
            await fetchCommModule();
            await fetchMeter();
            await fetchEvCharger();
            lastRefresh.value = Date.now();
            pushHaState();
        }

        // ── Last-refresh timer ────────────────────────────────────────────────
        const lastRefresh    = ref(Date.now());
        const secondsSince   = ref(0);

        // ── HA-exposed state ──────────────────────────────────────────────────
        function toPct(rawVal) {
            if (rawVal === undefined || rawVal === null || rawVal === '') return null;
            const n = parseFloat(rawVal);
            if (isNaN(n)) return null;
            return parseFloat((n * 100).toFixed(1));
        }

        const haState = computed(() => {
            const pm = essPointMap.value;
            const mppt1 = (pm['13001'] != null && pm['13002'] != null)
                ? parseFloat(pm['13001']) * parseFloat(pm['13002']) : null;
            const mppt2 = (pm['13105'] != null && pm['13106'] != null)
                ? parseFloat(pm['13105']) * parseFloat(pm['13106']) : null;
            const injW = (mppt1 != null && mppt2 != null) ? mppt1 + mppt2
                       : (mppt1 != null) ? mppt1
                       : (mppt2 != null) ? mppt2 : null;
            return {
                injection_power_kw:    injW != null ? parseFloat((injW / 1000).toFixed(2)) : null,
                battery_charge_w:      pm['13126'] != null ? parseFloat(pm['13126']) : null,
                battery_discharge_w:   pm['13150'] != null ? parseFloat(pm['13150']) : null,
                battery_level_pct:     toPct(pm['13141']),
                feed_in_power_w:       pm['13121'] != null ? parseFloat(pm['13121']) : null,
                load_power_w:          pm['13119'] != null ? parseFloat(pm['13119']) : null,
                updated_at:            new Date().toISOString(),
            };
        });

        async function pushHaState() {
            try {
                await fetch(`${BASE}/api/ha-state`, {
                    method:  'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify(haState.value),
                });
            } catch (_) { /* silent — server may not be reachable */ }
        }

        // ── Init + polling ────────────────────────────────────────────────────
        onMounted(async () => {
            recalcImgRect();
            window.addEventListener('resize', recalcImgRect);
            // Re-run after image fully loads (may be cached but fire anyway)
            const bgImg = document.querySelector('.home-bg');
            if (bgImg) bgImg.addEventListener('load', recalcImgRect);
            await refresh();
            // Poll every 60 seconds
            setInterval(refresh, 60 * 1000);
            // Tick the elapsed-time counter every second
            setInterval(() => {
                secondsSince.value = Math.floor((Date.now() - lastRefresh.value) / 1000);
            }, 1000);
        });

        return {
            activeTab, tabs,
            openPanel, closePanel, refreshActive,
            currentTabLabel, activeLoading, activeTimestamp,
            calibMode, calibX, calibY, coordsVisible, trackCoords,
            HOTSPOT_DEFS, hotspotStyle, overlayBarStyle,
            OVERLAY_DEFS, overlayStyle, overlayValues,
            connected, missingCreds,
            statusDotClass, statusLabel,
            secondsSince,
            stations, stationsLoading, stationError, stationTimestamp,
            psDetail, psDetailLoading, psDetailError, psDetailTimestamp, meterSerialNumber,
            devices, devicesLoading, devicesError, devicesTimestamp,
            battMetrics, battLoading, battError, battTimestamp,
            essMetrics, essLoading, essError, essTimestamp, essStatus,
            commMetrics, commLoading, commError, commTimestamp,
            meterMetrics, meterLoading, meterError, meterTimestamp,
            stationGroups,
            deviceGroups, faultClass, faultStatus,
            fetchStations, fetchDevices, fetchPowerStationDetail, fetchBattery, fetchEss, fetchCommModule, fetchMeter, fetchEvCharger, refresh
        };
    }
}).mount('#app');
