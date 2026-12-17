#!/bin/sh
# Runs once on first initialisation: separate database for Keycloak.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE DATABASE keycloak OWNER "$POSTGRES_USER";
SQL
