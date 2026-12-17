# FlowForge database: PostgreSQL 18
# - Runs as the non-root "postgres" user
# - Generates internal service passwords on first boot (no secrets in git)
FROM postgres:18-alpine

# Shared, internal-only volume for generated credentials (mounted read-only by other services)
RUN mkdir -p /run/ff-secrets && chown postgres:postgres /run/ff-secrets && chmod 755 /run/ff-secrets

COPY --chown=postgres:postgres --chmod=755 ff-entrypoint.sh /usr/local/bin/ff-entrypoint.sh
COPY --chown=postgres:postgres --chmod=755 init/ /docker-entrypoint-initdb.d/

USER postgres

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD pg_isready -U "${POSTGRES_USER:-flowforge}" -d "${POSTGRES_DB:-flowforge}" -h 127.0.0.1 || exit 1

ENTRYPOINT ["ff-entrypoint.sh"]
CMD ["postgres"]
