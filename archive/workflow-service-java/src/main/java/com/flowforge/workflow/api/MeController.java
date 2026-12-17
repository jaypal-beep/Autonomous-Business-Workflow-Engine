package com.flowforge.workflow.api;

import java.util.List;
import java.util.Map;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Who am I: used by the UI to build role-based navigation (the server still enforces every rule). */
@RestController
public class MeController {

    @GetMapping("/api/me")
    public Map<String, Object> me(@AuthenticationPrincipal Jwt jwt, JwtAuthenticationToken auth) {
        List<String> authorities = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).sorted().toList();
        return Map.of(
            "username", String.valueOf(jwt.getClaimAsString("preferred_username")),
            "name", String.valueOf(jwt.getClaimAsString("name")),
            "roles", authorities.stream().filter(a -> a.startsWith("ROLE_")).map(a -> a.substring(5)).toList(),
            "groups", authorities.stream().filter(a -> a.startsWith("GROUP_")).map(a -> a.substring(6)).toList());
    }
}
