package com.flowforge.workflow.lifecycle;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import org.flowable.engine.RepositoryService;
import org.flowable.engine.repository.Deployment;
import org.flowable.engine.repository.ProcessDefinition;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowforge.workflow.api.ApiErrors.Conflict;
import com.flowforge.workflow.api.ApiErrors.Forbidden;
import com.flowforge.workflow.pm.ProcessModel;

import tools.jackson.databind.ObjectMapper;

/**
 * Checked → Tested → Pending approval → Approved → Live (FR-006..FR-008).
 * Each step only works from the state before it, and every step is written to the audit log.
 */
@Service
public class LifecycleService {

    public record ApprovalItem(long id, String processKey, String processName, int version, String maker,
                               String makerComment, String submittedAt, String testStatus) {
    }

    public record LiveInfo(String processKey, int version, int engineVersion, String deployedBy) {
    }

    private record Latest(long processId, long versionId, int number, String status, String pmJson, String xml) {
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Simulator simulator;
    private final RepositoryService repository;

    public LifecycleService(JdbcTemplate jdbc, ObjectMapper json, Simulator simulator, RepositoryService repository) {
        this.jdbc = jdbc;
        this.json = json;
        this.simulator = simulator;
        this.repository = repository;
    }

    @Transactional
    public SimulationResult test(String key, String user) {
        Latest v = latest(key);
        if (v.xml() == null) {
            throw new Conflict("Fix the problems in Checks first. A workflow with errors can't be tested.");
        }
        if (!List.of("CHECKED", "TESTED", "RETURNED").contains(v.status())) {
            throw new Conflict("Version " + v.number() + " is " + label(v.status()) + ". Only checked versions can be tested.");
        }
        SimulationResult r = simulator.run(json.readValue(v.pmJson(), ProcessModel.class), v.xml(), user);
        jdbc.update("insert into simulation_run (version_id, status, summary, cases) values (?, ?, ?::jsonb, ?::jsonb)",
                v.versionId(), r.status(), json.writeValueAsString(r), json.writeValueAsString(r.cases()));
        setStatus(v, "PASSED".equals(r.status()) ? "TESTED" : "CHECKED");
        audit(user, "TEST", key, v.versionId(), Map.of("status", r.status(), "cases", r.cases().size()));
        return r;
    }

    @Transactional
    public void submit(String key, String comment, String user) {
        Latest v = latest(key);
        if (!"TESTED".equals(v.status())) {
            throw new Conflict("Run a test that passes before sending version " + v.number() + " for approval.");
        }
        jdbc.update("insert into approval_request (version_id, maker_id, maker_comment) values (?, ?, ?)", v.versionId(), user, comment);
        jdbc.update("update process_version set frozen = true where id = ?", v.versionId());
        setStatus(v, "PENDING_APPROVAL");
        audit(user, "SUBMIT", key, v.versionId(), Map.of("comment", comment == null ? "" : comment));
    }

    @Transactional
    public void decide(long approvalId, boolean approve, String comment, String user) {
        Map<String, Object> a = jdbc.query("""
                select r.status, r.maker_id, r.version_id, p.key from approval_request r
                join process_version v on v.id = r.version_id join process p on p.id = v.process_id where r.id = ?
                """, rs -> rs.next() ? Map.<String, Object>of("status", rs.getString(1), "maker", rs.getString(2),
                "versionId", rs.getLong(3), "key", rs.getString(4)) : null, approvalId);
        if (a == null) {
            throw new NoSuchElementException("This approval request does not exist.");
        }
        if (!"PENDING".equals(a.get("status"))) {
            throw new Conflict("This request was already decided.");
        }
        if (user.equals(a.get("maker"))) {
            throw new Forbidden("You sent this version for approval, so someone else must decide on it.");
        }
        if (!approve && (comment == null || comment.isBlank())) {
            throw new IllegalArgumentException("Say what needs to change, so the owner can fix it.");
        }
        long versionId = (Long) a.get("versionId");
        jdbc.update("""
                update approval_request set status = ?, checker_id = ?, checker_comment = ?, decided_at = now() where id = ?
                """, approve ? "APPROVED" : "RETURNED", user, comment, approvalId);
        jdbc.update("update process_version set frozen = ?, status = ? where id = ?", approve, approve ? "APPROVED" : "RETURNED", versionId);
        jdbc.update("update process set status = ?, updated_at = now() where key = ? and tenant_id = 'default'",
                approve ? "APPROVED" : "RETURNED", a.get("key"));
        audit(user, approve ? "APPROVE" : "RETURN", (String) a.get("key"), versionId, Map.of("comment", comment == null ? "" : comment));
    }

    @Transactional
    public LiveInfo goLive(String key, String user) {
        Latest v = latest(key);
        if (!"APPROVED".equals(v.status())) {
            throw new Conflict("Only an approved version can go live. Version " + v.number() + " is " + label(v.status()) + ".");
        }
        Deployment d = repository.createDeployment().name(key + " v" + v.number())
                .addString(key + ".bpmn20.xml", v.xml()).deploy();
        ProcessDefinition def = repository.createProcessDefinitionQuery().deploymentId(d.getId()).singleResult();
        // The previous live version stops taking new applications; ones already running finish on it.
        jdbc.update("""
                update process_version set status = 'REPLACED' where id in (
                  select d.version_id from deployment d join process_version v on v.id = d.version_id
                  where v.process_id = ? and d.status = 'LIVE')
                """, v.processId());
        jdbc.update("""
                update deployment set status = 'REPLACED' where status = 'LIVE'
                and version_id in (select id from process_version where process_id = ?)
                """, v.processId());
        jdbc.update("""
                insert into deployment (version_id, engine_deployment_id, engine_definition_key, engine_version, deployed_by)
                values (?, ?, ?, ?, ?)
                """, v.versionId(), d.getId(), def.getKey(), def.getVersion(), user);
        setStatus(v, "LIVE");
        audit(user, "GO_LIVE", key, v.versionId(), Map.of("engineVersion", def.getVersion()));
        return new LiveInfo(key, v.number(), def.getVersion(), user);
    }

    @Transactional(readOnly = true)
    public List<ApprovalItem> pendingApprovals() {
        return jdbc.query("""
                select r.id, p.key, p.name, v.number, r.maker_id, r.maker_comment, r.submitted_at::text,
                       (select s.status from simulation_run s where s.version_id = v.id order by s.id desc limit 1)
                from approval_request r join process_version v on v.id = r.version_id join process p on p.id = v.process_id
                where r.status = 'PENDING' and p.tenant_id = 'default' order by r.submitted_at
                """, (rs, i) -> new ApprovalItem(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getInt(4),
                rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8)));
    }

    private Latest latest(String key) {
        Latest v = jdbc.query("""
                select p.id, v.id, v.number, v.status, v.pm_json::text, v.bpmn_xml
                from process p join process_version v on v.process_id = p.id
                where p.tenant_id = 'default' and p.key = ? order by v.number desc limit 1
                """, rs -> rs.next() ? new Latest(rs.getLong(1), rs.getLong(2), rs.getInt(3), rs.getString(4),
                rs.getString(5), rs.getString(6)) : null, key);
        if (v == null) {
            throw new NoSuchElementException("Workflow \"" + key + "\" does not exist.");
        }
        return v;
    }

    private void setStatus(Latest v, String status) {
        jdbc.update("update process_version set status = ? where id = ?", status, v.versionId());
        jdbc.update("update process set status = ?, updated_at = now() where id = ?", status, v.processId());
    }

    private void audit(String user, String action, String key, long versionId, Map<String, Object> details) {
        jdbc.update("insert into audit_event (actor_id, action, entity, entity_id, version_id, details) values (?, ?, 'PROCESS', ?, ?, ?::jsonb)",
                user, action, key, versionId, json.writeValueAsString(details));
    }

    private static String label(String status) {
        return status.toLowerCase().replace('_', ' ');
    }
}
