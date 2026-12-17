package com.flowforge.workflow.config;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

class KeycloakRoleConverterTest {

    @Test
    void mapsRealmRolesAndGroups() {
        Jwt jwt = Jwt.withTokenValue("t").header("alg", "RS256")
            .claim("realm_access", Map.of("roles", List.of("PROCESS_OWNER", "APPROVER")))
            .claim("groups", List.of("/CLERK"))
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60))
            .build();

        List<String> authorities = new KeycloakRoleConverter().convert(jwt).stream()
            .map(GrantedAuthority::getAuthority).sorted().toList();

        assertEquals(List.of("GROUP_CLERK", "ROLE_APPROVER", "ROLE_PROCESS_OWNER"), authorities);
    }

    @Test
    void handlesTokenWithoutRoles() {
        Jwt jwt = Jwt.withTokenValue("t").header("alg", "RS256").claim("sub", "x")
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60)).build();
        assertEquals(0, new KeycloakRoleConverter().convert(jwt).size());
    }
}
