![Sungrow logo](icon.png)  
A Home Assistant add-on that connects to the Sungrow iSolarCloud API and provides a small built-in web dashboard (Ingress) plus a REST endpoint that can be consumed by Home Assistant sensors and automations.

## Pre-requisites

Before installing this add-on, you must obtain API credentials from the Sungrow iSolarCloud developer portal:

### 1. Register your application

- Log in to the iSolarCloud [developer portal](https://developer-api.isolarcloud.com/)

- Create a new application **without OAuth 2.0 access** (select "App Key/Secret Key" authentication type)
   - ⏳ **Note**: Application validation may take several days. Please be patient.

   ![Create application](readme/Picture1.png)

### 2. Obtain your credentials

- Once approved, click the **View** icon (first icon under 'Action' column) to view your application details

   ![View application details](readme/Picture2.png)

- Note down the following credentials — you'll need them to configure the add-on:

   | Add-on Config Field | Developer Portal Field |
   |---------------------|------------------------|
   | `app_key` | **App key** |
   | `secret_key` | **Secret key** |
   | `user_account` | Your **developer portal email** |
   | `user_password` | Your **developer portal password** |

   ![Credentials mapping](readme/Picture3.png)

### 3. Optional: Add to Home Assistant sidebar

After installing the add-on, you can optionally configure it to appear in the Home Assistant sidebar for quick access:

![Sidebar configuration](readme/Picture4.png)

### 4. Verify connection

Once configured and started, check the dashboard header for the connection status:

- 🟢 **Connected** — API authentication successful
- 🔴 **Disconnected** — verify your credentials and network connectivity
---
## Key features

- 🔌 Connects to the Sungrow iSolarCloud API (`gateway.isolarcloud.eu`) using App Key / Secret Key + account credentials
- 📊 Built-in web dashboard accessible via Home Assistant Ingress (panel title: "SungrowPP")
- ✅ Live connection status indicator and last-updated timer
- 🖼️ Image-mapped hotspots — click sections of the plant diagram to open device panels
- 🌤️ Real-time weather (Open-Meteo) shown on the dashboard
- ⚡ Live power overlays (MPPT, battery, feed-in, load) with sensible unit formatting (W → kW where appropriate)
- 🔁 Frontend polls the Sungrow API every 60s and pushes a compact HA-friendly state object to the add-on server
- 🌐 Several proxy endpoints provided for debugging and direct data access: `/api/status`, `/api/stations`, `/api/devices`, `/api/ess`, `/api/meter`, `/api/battery`, `/api/commmodule`, `/api/pskeys`

---

## Requirements

- Home Assistant OS or Home Assistant Supervised
- A valid Sungrow iSolarCloud account
- An API App Key and Secret Key (from the iSolarCloud developer portal)

---

## Installation

1. In Home Assistant go to **Settings → Add-ons → Add-on Store**
2. Click the **⋮ menu** → **Repositories** and add this repository URL
3. Find **Sungrow Power Plant** and click **Install**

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

> ⚠️ **Important**: The add-on validates all required credentials in `run.sh` on startup. If any of the four required fields (`app_key`, `secret_key`, `user_account`, `user_password`) are empty, the add-on will exit immediately with a `[FATAL]` error message in the logs.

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

## Home Assistant integration — REST sensor example

The frontend pushes a compact JSON object every poll cycle. The recommended way to consume it from Home Assistant is the REST integration. Example (add to your `configuration.yaml` or use the UI REST sensor):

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

### HA payload (fields)

| Field | Unit | Description |
| --- | --- | --- |
| `injection_power_kw` | kW | Total PV injection (MPPT1 + MPPT2), numeric (float) or null |
| `battery_charge_w` | W | Battery charging power (W) |
| `battery_discharge_w` | W | Battery discharging power (W) |
| `battery_level_pct` | % | Battery state-of-charge as percent (numeric) |
| `feed_in_power_w` | W | Current feed-in power to grid (W) |
| `load_power_w` | W | Current household load (W) |
| `updated_at` | ISO 8601 | Timestamp generated by the frontend at the time of the snapshot |
| `server_received_at` | ISO 8601 | Timestamp set by the server when it received the PUT |

> Note: values are `null` when data is unavailable (device offline, missing points, etc.).

---

## Implementation notes

- **Token & device caching**: The server caches authentication tokens and device metadata to reduce API calls. Tokens are automatically refreshed 5 minutes before the 1-hour iSolarCloud expiry.
- **Auto-retry on auth errors**: If a token expires mid-session (error code 303 or "token expired"), the server automatically re-authenticates and retries the request once.
- **Chinese → English translation**: Device `type_name` and `factory_name` strings are auto-translated from Chinese to English using a combination of known static translations (instant) and Google Translate API (cached) as fallback.
- **Unit formatting**: The frontend formats energy/power values using sensible units (Wh → kWh when > 100 Wh, W → kW when > 1000 W) for improved readability on the dashboard and in detail panels.
- **Mobile responsive**: The dashboard includes responsive CSS media queries to scale overlay text appropriately on mobile devices and small screens.

---

## Architecture

```text
Sungrow-power-plant/
├── Dockerfile
├── config.yaml         # Add-on manifest (ingress configured, panel_title: "SungrowPP")
├── run.sh              # Entrypoint: validates credentials, exports env vars, starts server
├── apparmor.txt        # AppArmor security profile
├── icon.png            # Add-on icon (shown in HA add-on store)
├── logo.png            # Add-on logo
├── public/
│   ├── index.html      # Dashboard (Vue 3 SPA)
│   ├── style.css       # Styles (responsive, mobile-friendly)
│   ├── app.js          # API calls & UI logic (polling + HA push)
│   └── images/
│       └── default.png # Background diagram image
└── server/
    ├── package.json    # Node.js dependencies
    ├── server.js       # Express server entry
    └── routes/
        └── api.js      # API proxy routes + HA state endpoint
```

---

## Supported architectures

- `amd64` ✅ Supported
- `aarch64` ✅ Supported

---

## Developer / API endpoints

The add-on exposes several Express routes (proxied to iSolarCloud) which are useful for debugging or direct access:

- GET `/api/status` — login status and missing-config check
- GET `/api/stations` — power station list
- GET `/api/devices` — device list for the first known station (type names are auto-translated to English when possible)
- GET `/api/ess` — real-time ESS (Energy Storage System) data
- GET `/api/meter` — real-time Meter data
- GET `/api/battery` — real-time Battery data
- GET `/api/commmodule` — communication module data
- GET `/api/pskeys` — cached mapping of device_sn → ps_key

The frontend also PUTs the latest compact HA state to:

- PUT `/api/ha-state` — called by the frontend after each successful refresh
- GET `/api/ha-state` — returns the last pushed HA-friendly payload

The server stores a `server_received_at` timestamp for each pushed HA state.

---

## License

**Copyright © GIOhnny SoftWare — All rights reserved.**

This software is provided for personal use only. You may install and use this Home Assistant add-on, but you may **not**:

- Copy, modify, or create derivative works
- Redistribute or republish the code
- Use it for commercial purposes

For licensing inquiries or permission requests, please contact me at giohnny@gmail.com

---

## Contributing

This is a closed-source project. If you encounter issues or have feature requests, please open an issue in the repository. Pull requests are not accepted at this time.
