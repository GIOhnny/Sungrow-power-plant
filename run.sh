#!/bin/sh

echo "[INFO] Starting Sungrow Power Plant add-on..."

OPTIONS_FILE=/data/options.json

if [ ! -f "$OPTIONS_FILE" ]; then
    echo "[FATAL] Options file not found: $OPTIONS_FILE"
    exit 1
fi

echo "[INFO] Raw options.json:"
cat "$OPTIONS_FILE"
echo ""

APP_KEY=$(jq -r '.app_key // empty' "$OPTIONS_FILE")
SECRET_KEY=$(jq -r '.secret_key // empty' "$OPTIONS_FILE")
USER_ACCOUNT=$(jq -r '.user_account // empty' "$OPTIONS_FILE")
USER_PASSWORD=$(jq -r '.user_password // empty' "$OPTIONS_FILE")

if [ -z "${APP_KEY}" ]; then
    echo "[FATAL] app_key is not set in add-on options."
    exit 1
fi

if [ -z "${SECRET_KEY}" ]; then
    echo "[FATAL] secret_key is not set in add-on options."
    exit 1
fi

if [ -z "${USER_ACCOUNT}" ]; then
    echo "[FATAL] user_account is not set in add-on options."
    exit 1
fi

if [ -z "${USER_PASSWORD}" ]; then
    echo "[FATAL] user_password is not set in add-on options."
    exit 1
fi

echo "[INFO] All credentials loaded successfully."

echo "[INFO] Generating /www/config.js..."
cat > /www/config.js <<JSEOF
window.SUNGROW_CONFIG = {
  appKey: "${APP_KEY}",
  secretKey: "${SECRET_KEY}",
  userAccount: "${USER_ACCOUNT}",
  userPassword: "${USER_PASSWORD}"
};
JSEOF

echo "[INFO] config.js written:"
cat /www/config.js

echo "[INFO] Starting HTTP server on port 8000..."
cd /www
exec python3 -m http.server 8000