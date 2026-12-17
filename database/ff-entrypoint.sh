#!/bin/sh
# Generates random internal credentials once, then hands over to the official entrypoint.
set -eu
CRED_DIR=/run/ff-secrets
umask 022

generate() {
  if [ ! -s "$CRED_DIR/$1" ]; then
    head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32 > "$CRED_DIR/$1"
  fi
}

generate db_password
generate kc_admin_password

export POSTGRES_PASSWORD_FILE="$CRED_DIR/db_password"
exec docker-entrypoint.sh "$@"
