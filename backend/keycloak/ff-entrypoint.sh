#!/bin/bash
# Reads generated credentials from the internal secrets volume (never from git or env files).
set -euo pipefail
CRED_DIR=/run/ff-secrets
export KC_DB_PASSWORD="$(<"$CRED_DIR/db_password")"
export KC_BOOTSTRAP_ADMIN_USERNAME="${KC_BOOTSTRAP_ADMIN_USERNAME:-ffadmin}"
export KC_BOOTSTRAP_ADMIN_PASSWORD="$(<"$CRED_DIR/kc_admin_password")"
exec /opt/keycloak/bin/kc.sh "$@"
