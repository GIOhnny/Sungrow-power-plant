# Sungrow Power Plant — Home Assistant Add-on

![Sungrow logo](icon.png)

A Home Assistant add-on that connects to the **Sungrow iSolarCloud API** and displays live power plant data through a built-in web dashboard.

---

## Features

- 🔌 Connects to the Sungrow iSolarCloud API (`gateway.isolarcloud.eu`)
- 📊 Built-in web dashboard accessible via Home Assistant Ingress
- ✅ Live connection status indicator with elapsed-time counter
- �️ Image-mapped hotspots — click any section of the plant diagram to open its data panel
- 🌤️ Real-time weather overlay (temperature + condition) from Open-Meteo
- ⚡ Live power overlays on the diagram (strings, battery, feed-in, load)
- 🔄 Auto-refreshes every 60 seconds; manual Refresh button available
- 🏠 Exposes a `/api/ha-state` REST endpoint for Home Assistant sensors & automations
- 🐛 Structured server-side debug logging (set `log_level: debug` in add-on config)

---

## Requirements

- Home Assistant OS or Home Assistant Supervised
- A valid [Sungrow iSolarCloud](https://www.isolarcloud.eu) account
- An API **App Key** and **Secret Key** (obtainable from the iSolarCloud developer portal)

---

## Installation

1. In Home Assistant, go to **Settings → Add-ons → Add-on Store**
2. Click the **⋮ menu** (top right) → **Repositories**
3. Add the URL of this repository and click **Add**
4. Find **Sungrow Power Plant** in the list and click **Install**

---

## Configuration

Before starting the add-on, fill in all required fields in the **Configuration** tab:

| Option | Required | Description |
| --- | --- | --- |
| `app_key` | ✅ | Your iSolarCloud API App Key |
| `secret_key` | ✅ | Your iSolarCloud API Secret Key (used as `x-access-key`) |
| `user_account` | ✅ | Your iSolarCloud account email / username |
| `user_password` | ✅ | Your iSolarCloud account password |
| `log_level` | ➖ | Log verbosity: `trace`, `debug`, `info`, `warning`, `error`, `fatal` (default: `info`) |
| `log_format` | ➖ | Log format: `plain` or `json` (default: `plain`) |

> ⚠️ The add-on will **refuse to start** if any of the four required fields are left empty.

---

## Usage

1. Configure the add-on as described above
2. Click **Start**
3. Open the dashboard via the **SungrowPP** panel in the Home Assistant sidebar, or navigate to:

   ```text
   http://<your-ha-ip>:8000
   ```

4. The header will display:
   - 🟢 **Status: Connected** — API login successful
   - 🔴 **Status: Disconnected** — check your credentials or network connectivity
   - A **live timer** next to Refresh shows how many seconds ago the last poll completed (turns amber when ≥ 55 s)

---

## Home Assistant Integration — REST sensor

The add-on exposes a `/api/ha-state` endpoint that is updated after every 60-second poll cycle.  
You can consume it in `configuration.yaml` to create sensors usable in dashboards and automations:

```yaml
rest:
  - resource: "http://localhost:8000/api/ha-state"
    scan_interval: 60
    sensor:
      - name: "Sungrow Injection Power"
        value_template: "{{ value_json.injection_power_kw }}"
        unit_of_measurement: "kW"
        device_class: power
        state_class: measurement

      - name: "Sungrow Battery Charge"
        value_template: "{{ value_json.battery_charge_w }}"
        unit_of_measurement: "W"
        device_class: power
        state_class: measurement

      - name: "Sungrow Battery Discharge"
        value_template: "{{ value_json.battery_discharge_w }}"
        unit_of_measurement: "W"
        device_class: power
        state_class: measurement

      - name: "Sungrow Battery Level"
        value_template: "{{ value_json.battery_level_pct }}"
        unit_of_measurement: "%"
        device_class: battery
        state_class: measurement

      - name: "Sungrow Feed-in Power"
        value_template: "{{ value_json.feed_in_power_w }}"
        unit_of_measurement: "W"
        device_class: power
        state_class: measurement

      - name: "Sungrow Load Power"
        value_template: "{{ value_json.load_power_w }}"
        unit_of_measurement: "W"
        device_class: power
        state_class: measurement
```

### Payload fields

| Field | Unit | Description |
| --- | --- | --- |
| `injection_power_kw` | kW | MPPT1 + MPPT2 total injection power |
| `battery_charge_w` | W | Battery charging power |
| `battery_discharge_w` | W | Battery discharging power |
| `battery_level_pct` | % | Battery state-of-charge |
| `feed_in_power_w` | W | Feed-in power to grid |
| `load_power_w` | W | Current household load |
| `updated_at` | ISO 8601 | Timestamp of last frontend poll |
| `server_received_at` | ISO 8601 | Timestamp when server received the push |

> **Note:** fields are `null` when the corresponding device is offline or data is unavailable.


## Architecture

```text
Sungrow-power-plant/
├── Dockerfile          # Add-on container definition
├── config.yaml         # Home Assistant add-on manifest
├── run.sh              # Entrypoint: validates config, starts server
├── apparmor.txt        # AppArmor security profile
├── icon.png            # Add-on icon (250×250)
├── logo.png            # Add-on logo
├── public/
│   ├── index.html      # Main dashboard page
│   ├── style.css       # Styles
│   ├── app.js          # API calls & UI logic
│   └── images/         # Background image assets
└── server/
    ├── server.js       # Express server entry
    └── routes/
        └── api.js      # API proxy routes + HA state endpoint
```

---

## Supported Architectures

| Architecture | Supported |
| --- | --- |
| `amd64` | ✅ |
| `aarch64` | ✅ |

---

## License

MIT
