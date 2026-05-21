#!/usr/bin/with-contenv bashio

bashio::log.info "Starting Sungrow Power Plant add-on..."

# Read required parameters
APP_KEY=$(bashio::config 'app_key')
SECRET_KEY=$(bashio::config 'secret_key')
USER_ACCOUNT=$(bashio::config 'user_account')
USER_PASSWORD=$(bashio::config 'user_password')

# Validate required parameters
if bashio::var.is_empty "${APP_KEY}"; then
    bashio::log.fatal "App Key is not set. Please configure 'app_key' in the add-on options."
    exit 1
fi

if bashio::var.is_empty "${SECRET_KEY}"; then
    bashio::log.fatal "Secret Key is not set. Please configure 'secret_key' in the add-on options."
    exit 1
fi

if bashio::var.is_empty "${USER_ACCOUNT}"; then
    bashio::log.fatal "User Account is not set. Please configure 'user_account' in the add-on options."
    exit 1
fi

if bashio::var.is_empty "${USER_PASSWORD}"; then
    bashio::log.fatal "User Password is not set. Please configure 'user_password' in the add-on options."
    exit 1
fi

bashio::log.info "All configuration parameters loaded successfully."

export APP_KEY="${APP_KEY}"
export SECRET_KEY="${SECRET_KEY}"
export USER_ACCOUNT="${USER_ACCOUNT}"
export USER_PASSWORD="${USER_PASSWORD}"

# Generate config.js for the web application
bashio::log.info "Generating web app configuration..."
cat > /www/config.js <<EOF
window.SUNGROW_CONFIG = {
  appKey: "${APP_KEY}",
  secretKey: "${SECRET_KEY}",
  userAccount: "${USER_ACCOUNT}",
  userPassword: "${USER_PASSWORD}"
};
EOF

# Serve from /www directory
cd /www
python3 -m http.server 8000