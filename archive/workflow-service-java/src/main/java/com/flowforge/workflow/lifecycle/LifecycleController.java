package com.flowforge.workflow.lifecycle;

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

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

@RestController
@Validated
public class LifecycleController {

    private static final String KEY = "[A-Za-z][A-Za-z0-9_]{0,63}";

    public record SubmitRequest(@Size(max = 1000) String comment) {
    }

    public record DecisionRequest(@NotNull @Pattern(regexp = "APPROVE|RETURN") String decision, @Size(max = 1000) String comment) {
    }

    private final LifecycleService service;

    public LifecycleController(LifecycleService service) {
        this.service = service;
    }

    @PostMapping("/api/v1/processes/{key}/test")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public SimulationResult test(@PathVariable @Pattern(regexp = KEY) String key, Authentication auth) {
        return service.test(key, Actors.name(auth));
    }

    @PostMapping("/api/v1/processes/{key}/submit")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public Map<String, String> submit(@PathVariable @Pattern(regexp = KEY) String key, @Valid @RequestBody SubmitRequest req,
                                      Authentication auth) {
        service.submit(key, req.comment(), Actors.name(auth));
        return Map.of("status", "PENDING_APPROVAL");
    }

    @PostMapping("/api/v1/processes/{key}/go-live")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public LifecycleService.LiveInfo goLive(@PathVariable @Pattern(regexp = KEY) String key, Authentication auth) {
        return service.goLive(key, Actors.name(auth));
    }

    @GetMapping("/api/v1/approvals")
    @PreAuthorize("hasRole('APPROVER')")
    public List<LifecycleService.ApprovalItem> approvals() {
        return service.pendingApprovals();
    }

    @PostMapping("/api/v1/approvals/{id}/decision")
    @PreAuthorize("hasRole('APPROVER')")
    public Map<String, String> decide(@PathVariable long id, @Valid @RequestBody DecisionRequest req, Authentication auth) {
        boolean approve = "APPROVE".equals(req.decision());
        service.decide(id, approve, req.comment(), Actors.name(auth));
        return Map.of("status", approve ? "APPROVED" : "RETURNED");
    }
}
