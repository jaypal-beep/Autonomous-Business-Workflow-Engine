package com.flowforge.workflow.runtime;

import java.util.List;
import java.util.Map;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.flowforge.workflow.config.Actors;

import jakarta.validation.constraints.Pattern;

@RestController
@Validated
@PreAuthorize("isAuthenticated()")
public class ApplicationController {

    public record CompleteRequest(Map<String, Object> values) {
    }

    private final ApplicationService service;

    public ApplicationController(ApplicationService service) {
        this.service = service;
    }

    @GetMapping("/api/v1/services")
    public List<ApplicationService.LiveService> services() {
        return service.liveServices();
    }

    @PostMapping("/api/v1/services/{key}/start")
    public ApplicationService.Started start(@PathVariable @Pattern(regexp = "[A-Za-z][A-Za-z0-9_]{0,63}") String key, Authentication auth) {
        return service.start(key, Actors.name(auth));
    }

    @GetMapping("/api/v1/applications/mine")
    public List<ApplicationService.ApplicationItem> mine(Authentication auth) {
        return service.mine(Actors.name(auth));
    }

    @GetMapping("/api/v1/tasks")
    public List<ApplicationService.TaskItem> inbox(Authentication auth) {
        return service.inbox(Actors.name(auth), Actors.groups(auth));
    }

    @GetMapping("/api/v1/tasks/{id}")
    public ApplicationService.TaskDetail task(@PathVariable @Pattern(regexp = "[A-Za-z0-9-]{1,64}") String id, Authentication auth) {
        return service.detail(id, Actors.name(auth), Actors.groups(auth));
    }

    @PostMapping("/api/v1/tasks/{id}/complete")
    public Map<String, String> complete(@PathVariable @Pattern(regexp = "[A-Za-z0-9-]{1,64}") String id,
                                        @RequestBody CompleteRequest req, Authentication auth) {
        service.complete(id, req.values(), Actors.name(auth), Actors.groups(auth));
        return Map.of("status", "DONE");
    }
}
