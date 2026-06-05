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

if [ -z "${APP_KEY}" ];       then echo "[FATAL] app_key is not set.";      exit 1; fi
if [ -z "${SECRET_KEY}" ];    then echo "[FATAL] secret_key is not set.";   exit 1; fi
if [ -z "${USER_ACCOUNT}" ];  then echo "[FATAL] user_account is not set."; exit 1; fi
if [ -z "${USER_PASSWORD}" ]; then echo "[FATAL] user_password is not set.";exit 1; fi

echo "[INFO] All credentials loaded successfully."

# Export credentials as environment variables for the Node.js server
export APP_KEY="${APP_KEY}"
export SECRET_KEY="${SECRET_KEY}"
export USER_ACCOUNT="${USER_ACCOUNT}"
export USER_PASSWORD="${USER_PASSWORD}"
export LOG_LEVEL=$(jq -r '.log_level // "info"' "$OPTIONS_FILE")
export PORT=8000

echo "[INFO] Starting Node.js server on port ${PORT}..."
cd /app
exec node server/server.js