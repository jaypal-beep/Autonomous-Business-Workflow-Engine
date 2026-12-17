package com.flowforge.workflow.generate;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientException;

import com.flowforge.workflow.config.Actors;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

@RestController
@Validated
@RequestMapping("/api/v1/processes")
public class GenerateController {

    static final String KEY = "[A-Za-z][A-Za-z0-9_]{0,63}";

    public record GenerateRequest(
            @NotBlank @Size(min = 10, max = 8000) String description,
            @Pattern(regexp = "en|gu") String language) {
    }

    public record RefineRequest(
            @NotBlank @Size(min = 3, max = 2000) String message,
            @Pattern(regexp = "en|gu") String language) {
    }

    private final GenerationService service;

    public GenerateController(GenerationService service) {
        this.service = service;
    }

    @PostMapping("/generate")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public GenerationService.VersionView generate(@Valid @RequestBody GenerateRequest req, Authentication auth) {
        return service.generate(req.description(), lang(req.language()), Actors.name(auth));
    }

    @PostMapping("/{key}/refine")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public GenerationService.VersionView refine(@PathVariable @Pattern(regexp = KEY) String key,
                                                @Valid @RequestBody RefineRequest req, Authentication auth) {
        return service.refine(key, req.message(), lang(req.language()), Actors.name(auth));
    }

    @GetMapping("/{key}/latest")
    @PreAuthorize("hasAnyRole('PROCESS_OWNER','APPROVER','ADMIN','AUDITOR')")
    public ResponseEntity<GenerationService.VersionView> latest(@PathVariable @Pattern(regexp = KEY) String key) {
        GenerationService.VersionView v = service.latest(key);
        return v == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(v);
    }

    @GetMapping("/{key}/versions")
    @PreAuthorize("hasAnyRole('PROCESS_OWNER','APPROVER','ADMIN','AUDITOR')")
    public List<GenerationService.VersionRow> versions(@PathVariable @Pattern(regexp = KEY) String key) {
        return service.versions(key);
    }

    @GetMapping("/{key}/versions/{number}")
    @PreAuthorize("hasAnyRole('PROCESS_OWNER','APPROVER','ADMIN','AUDITOR')")
    public ResponseEntity<GenerationService.VersionView> version(@PathVariable @Pattern(regexp = KEY) String key,
                                                                 @PathVariable int number) {
        GenerationService.VersionView v = service.version(key, number);
        return v == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(v);
    }

    @PostMapping("/{key}/versions/{number}/restore")
    @PreAuthorize("hasRole('PROCESS_OWNER')")
    public GenerationService.VersionView restore(@PathVariable @Pattern(regexp = KEY) String key, @PathVariable int number,
                                                 Authentication auth) {
        return service.restore(key, number, Actors.name(auth));
    }

    @GetMapping("/{key}/conversation")
    @PreAuthorize("hasAnyRole('PROCESS_OWNER','APPROVER','ADMIN','AUDITOR')")
    public List<GenerationService.Turn> conversation(@PathVariable @Pattern(regexp = KEY) String key) {
        return service.conversation(key);
    }

    @ExceptionHandler(RestClientException.class)
    ResponseEntity<Map<String, String>> aiDown(RestClientException e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("message", "The AI assistant is not available right now. Your text is kept; please try again."));
    }

    private static String lang(String l) {
        return l == null ? "en" : l;
    }
}
