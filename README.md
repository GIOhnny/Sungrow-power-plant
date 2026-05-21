# Sungrow Power Plant — Home Assistant Add-on

![Sungrow logo](icon.png)

A Home Assistant add-on that connects to the **Sungrow iSolarCloud API** and displays live power plant data through a built-in web dashboard.

---

## Features

- 🔌 Connects to the Sungrow iSolarCloud API (`gateway.isolarcloud.eu`)
- 📊 Built-in web dashboard accessible via Home Assistant Ingress
- ✅ Live connection status indicator in the header
- 📋 One-click copy of the API token
- 🔄 Auto-refreshes the connection status every 5 minutes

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
   - 🟢 **Status: Connected** — API login successful; a **Copy token** button appears to copy the session token to the clipboard
   - 🔴 **Status: Disconnected** — check your credentials or network connectivity

---

## Architecture

```text
Sungrow-power-plant/
├── Dockerfile          # Add-on container definition
├── config.yaml         # Home Assistant add-on manifest
├── run.sh              # Entrypoint: validates config, generates config.js, starts server
├── apparmor.txt        # AppArmor security profile
├── icon.png            # Add-on icon (250×250)
├── logo.png            # Add-on logo
└── www/
    ├── index.html      # Main dashboard page
    ├── style.css       # Styles
    ├── app.js          # API calls & UI logic
    └── config.js       # ⚙️ Generated at runtime — never committed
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
