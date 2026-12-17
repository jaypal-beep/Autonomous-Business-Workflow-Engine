package com.flowforge.workflow.api;

import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Process list (S-02). Creation, versions and approvals arrive in the next iterations. */
@RestController
@RequestMapping("/api/v1/processes")
public class ProcessController {

    private final JdbcTemplate jdbc;

    public ProcessController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('PROCESS_OWNER','APPROVER','ADMIN','AUDITOR')")
    public List<Map<String, Object>> list() {
        return jdbc.queryForList("""
            select p.key, p.name, p.status, p.updated_at,
                   (select max(v.number) from process_version v where v.process_id = p.id) as latest_version,
                   (select v.number from deployment d join process_version v on v.id = d.version_id
                     where v.process_id = p.id and d.status = 'LIVE' order by d.id desc limit 1) as live_version
            from process p
            where p.tenant_id = 'default'
            order by p.updated_at desc
            """);
    }
}
