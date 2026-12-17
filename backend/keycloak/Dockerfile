# FlowForge identity provider: Keycloak 26 (served under /auth behind the frontend proxy)
FROM quay.io/keycloak/keycloak:26.8 AS builder
ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_HTTP_RELATIVE_PATH=/auth
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8
COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY --chown=1000:0 realm-flowforge.json /opt/keycloak/data/import/realm-flowforge.json
COPY --chown=1000:0 --chmod=755 ff-entrypoint.sh /opt/keycloak/bin/ff-entrypoint.sh

ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_HTTP_RELATIVE_PATH=/auth \
    KC_HTTP_ENABLED=true \
    KC_HOSTNAME_STRICT=false \
    KC_PROXY_HEADERS=xforwarded

USER 1000

# Keycloak images ship without curl: probe the management port with bash /dev/tcp
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=10 \
  CMD bash -c 'exec 3<>/dev/tcp/127.0.0.1/9000 && printf "GET /auth/health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n" >&3 && grep -q "\"UP\"" <&3'

ENTRYPOINT ["/opt/keycloak/bin/ff-entrypoint.sh"]
CMD ["start", "--optimized", "--import-realm"]
