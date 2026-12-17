package com.flowforge.workflow.config;

import java.util.List;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/** Who is calling: readable user name (stored in audit and maker/checker columns) and business groups. */
public final class Actors {

    private Actors() {
    }

    public static String name(Authentication auth) {
        if (auth instanceof JwtAuthenticationToken jwt) {
            String u = jwt.getToken().getClaimAsString("preferred_username");
            if (u != null && !u.isBlank()) {
                return u;
            }
        }
        return auth.getName();
    }

    public static List<String> groups(Authentication auth) {
        return auth.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .filter(a -> a.startsWith("GROUP_")).map(a -> a.substring(6)).toList();
    }

    public static boolean hasRole(Authentication auth, String role) {
        return auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_" + role));
    }
}
