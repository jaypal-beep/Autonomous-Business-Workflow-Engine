package com.flowforge.workflow.generate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowforge.workflow.api.ApiErrors.Conflict;
import com.flowforge.workflow.lifecycle.SimulationResult;
import com.flowforge.workflow.pm.BpmnGenerator;
import com.flowforge.workflow.pm.Issue;
import com.flowforge.workflow.pm.ModelDiff;
import com.flowforge.workflow.pm.ModelValidator;
import com.flowforge.workflow.pm.ProcessModel;

import tools.jackson.databind.ObjectMapper;

/** Versions of a workflow: generate (FR-001..004), refine by chat and undo (FR-005), and reading them back. */
@Service
public class GenerationService {

    public record ApprovalView(long id, String status, String maker, String checker, String makerComment,
                               String checkerComment, String submittedAt, String decidedAt) {
    }

    public record VersionView(String processKey, String processName, int version, String status, String source,
                              List<String> notes, List<Issue> issues, ProcessModel model, String bpmnXml,
                              List<ModelDiff.Change> changes, Integer liveVersion, ApprovalView approval,
                              SimulationResult testRun, String author, String createdAt) {
    }

    public record VersionRow(int number, String cause, String status, String author, String createdAt) {
    }

    public record Turn(String role, String text, Integer version, String at) {
    }

    private final AiClient ai;
    private final ModelValidator validator;
    private final BpmnGenerator bpmn;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public GenerationService(AiClient ai, ModelValidator validator, BpmnGenerator bpmn, JdbcTemplate jdbc, ObjectMapper json) {
        this.ai = ai;
        this.validator = validator;
        this.bpmn = bpmn;
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional
    public VersionView generate(String description, String language, String user) {
        long t0 = System.currentTimeMillis();
        AiClient.GenerateResult result = ai.generate(description, language, knownRoles());
        Saved saved = save(result.model(), "GENERATE", user);
        turn(saved, "USER", description, language, (int) (System.currentTimeMillis() - t0));
        return view(saved, result.source(), result.notes());
    }

    @Transactional
    public VersionView refine(String key, String message, String language, String user) {
        long t0 = System.currentTimeMillis();
        ProcessModel current = latestModel(key);
        AiClient.GenerateResult result = ai.refine(message, language, knownRoles(), current);
        ProcessModel pm = result.model();
        // The workflow keeps its identity whatever the AI returns.
        pm = new ProcessModel(key, pm.nameEn(), pm.nameGu(), pm.steps(), pm.flows());
        Saved saved = save(pm, "CHAT", user);
        turn(saved, "USER", message, language, null);
        turn(saved, "ASSISTANT", summary(saved.changes()), language, (int) (System.currentTimeMillis() - t0));
        return view(saved, result.source(), result.notes());
    }

    @Transactional
    public VersionView restore(String key, int number, String user) {
        latestModel(key); // existence + not frozen
        String pmJson = jdbc.query("""
                select v.pm_json::text from process_version v join process p on p.id = v.process_id
                where p.tenant_id = 'default' and p.key = ? and v.number = ?
                """, rs -> rs.next() ? rs.getString(1) : null, key, number);
        if (pmJson == null) {
            throw new NoSuchElementException("Version " + number + " does not exist.");
        }
        Saved saved = save(json.readValue(pmJson, ProcessModel.class), "UNDO", user);
        turn(saved, "ASSISTANT", "Restored version " + number + " as version " + saved.number() + ".", "en", null);
        return view(saved, "saved", List.of());
    }

    @Transactional(readOnly = true)
    public VersionView latest(String key) {
        return version(key, null);
    }

    /** A version by number, or the latest when number is null; null if the workflow does not exist. */
    @Transactional(readOnly = true)
    public VersionView version(String key, Integer number) {
        return jdbc.query("""
                select p.key, p.name, v.number, v.status, v.pm_json::text, v.bpmn_xml, r.issues::text, v.id,
                       v.author_id, v.created_at::text, pv.pm_json::text
                from process p join process_version v on v.process_id = p.id
                left join process_version pv on pv.id = v.parent_version_id
                left join lateral (select issues from validation_report where version_id = v.id order by id desc limit 1) r on true
                where p.tenant_id = 'default' and p.key = ? and (?::int is null or v.number = ?::int)
                order by v.number desc limit 1
                """, rs -> {
                    if (!rs.next()) {
                        return null;
                    }
                    long versionId = rs.getLong(8);
                    ProcessModel pm = json.readValue(rs.getString(5), ProcessModel.class);
                    ProcessModel parent = rs.getString(11) == null ? null : json.readValue(rs.getString(11), ProcessModel.class);
                    return new VersionView(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getString(4), "saved", List.of(),
                            rs.getString(7) == null ? List.of() : List.of(json.readValue(rs.getString(7), Issue[].class)),
                            pm, rs.getString(6), ModelDiff.compare(parent, pm), liveVersion(rs.getString(1)),
                            approval(versionId), testRun(versionId), rs.getString(9), rs.getString(10));
                }, key, number, number);
    }

    @Transactional(readOnly = true)
    public List<VersionRow> versions(String key) {
        return jdbc.query("""
                select v.number, v.cause, v.status, v.author_id, v.created_at::text
                from process_version v join process p on p.id = v.process_id
                where p.tenant_id = 'default' and p.key = ? order by v.number desc
                """, (rs, i) -> new VersionRow(rs.getInt(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5)), key);
    }

    @Transactional(readOnly = true)
    public List<Turn> conversation(String key) {
        return jdbc.query("""
                select t.role, t.text, v.number, t.created_at::text
                from conversation_turn t join process p on p.id = t.process_id
                left join process_version v on v.id = t.version_id
                where p.tenant_id = 'default' and p.key = ? order by t.id
                """, (rs, i) -> new Turn(rs.getString(1), rs.getString(2), (Integer) rs.getObject(3), rs.getString(4)), key);
    }

    // ---------------------------------------------------------------------------------------------

    private record Saved(long processId, long versionId, int number, String status, ProcessModel model, String xml,
                         List<Issue> issues, List<ModelDiff.Change> changes) {
    }

    private Saved save(ProcessModel pm, String cause, String user) {
        List<Issue> issues = validator.validate(pm, knownRoles());
        boolean ok = !ModelValidator.hasErrors(issues);
        String xml = ok ? bpmn.generate(pm) : null;
        String pmJson = json.writeValueAsString(pm);
        String status = ok ? "CHECKED" : "DRAFT";

        Long processId = jdbc.query("select id from process where tenant_id = 'default' and key = ?",
                rs -> rs.next() ? rs.getLong(1) : null, pm.key());
        if (processId == null) {
            processId = jdbc.queryForObject(
                    "insert into process (key, name, owner_id, status) values (?, ?, ?, ?) returning id",
                    Long.class, pm.key(), pm.nameEn(), user, status);
        } else {
            jdbc.update("update process set name = ?, status = ?, updated_at = now() where id = ?", pm.nameEn(), status, processId);
        }
        int number = jdbc.queryForObject(
                "select coalesce(max(number), 0) + 1 from process_version where process_id = ?", Integer.class, processId);
        Map<String, Object> parent = jdbc.query(
                "select id, pm_json::text as pm from process_version where process_id = ? order by number desc limit 1",
                rs -> rs.next() ? Map.<String, Object>of("id", rs.getLong(1), "pm", rs.getString(2)) : null, processId);
        Long versionId = jdbc.queryForObject("""
                insert into process_version (process_id, number, pm_json, bpmn_xml, cause, parent_version_id, author_id, content_hash, status)
                values (?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?) returning id
                """, Long.class, processId, number, pmJson, xml, cause, parent == null ? null : parent.get("id"), user,
                sha256(pmJson), status);
        jdbc.update("insert into validation_report (version_id, status, issues) values (?, ?, ?::jsonb)",
                versionId, ok ? "PASSED" : "FAILED", json.writeValueAsString(issues));
        List<ModelDiff.Change> changes = parent == null ? List.of()
                : ModelDiff.compare(json.readValue((String) parent.get("pm"), ProcessModel.class), pm);
        audit(user, cause, pm.key(), versionId, Map.of("issues", issues.size(), "changes", changes.size()));
        return new Saved(processId, versionId, number, status, pm, xml, issues, changes);
    }

    private ProcessModel latestModel(String key) {
        Map<String, Object> row = jdbc.query("""
                select v.pm_json::text as pm, v.status from process_version v join process p on p.id = v.process_id
                where p.tenant_id = 'default' and p.key = ? order by v.number desc limit 1
                """, rs -> rs.next() ? Map.<String, Object>of("pm", rs.getString(1), "status", rs.getString(2)) : null, key);
        if (row == null) {
            throw new NoSuchElementException("Workflow \"" + key + "\" does not exist.");
        }
        if ("PENDING_APPROVAL".equals(row.get("status"))) {
            throw new Conflict("This version is waiting for approval, so it can't be changed. "
                    + "Wait for the decision, or ask the approver to return it.");
        }
        return json.readValue((String) row.get("pm"), ProcessModel.class);
    }

    private VersionView view(Saved s, String source, List<String> notes) {
        return new VersionView(s.model().key(), s.model().nameEn(), s.number(), s.status(), source,
                notes == null ? List.of() : notes, s.issues(), s.model(), s.xml(), s.changes(),
                liveVersion(s.model().key()), null, null, null, null);
    }

    private void turn(Saved s, String role, String text, String language, Integer latencyMs) {
        jdbc.update("insert into conversation_turn (process_id, version_id, role, text, language, latency_ms) values (?, ?, ?, ?, ?, ?)",
                s.processId(), s.versionId(), role, text, language, latencyMs);
    }

    private static String summary(List<ModelDiff.Change> changes) {
        if (changes.isEmpty()) {
            return "No changes were needed.";
        }
        StringBuilder b = new StringBuilder("Done. ");
        changes.stream().limit(6).forEach(c -> b.append(c.text()).append(". "));
        if (changes.size() > 6) {
            b.append("And ").append(changes.size() - 6).append(" more.");
        }
        return b.toString().trim();
    }

    private Integer liveVersion(String key) {
        return jdbc.query("""
                select v.number from deployment d join process_version v on v.id = d.version_id
                join process p on p.id = v.process_id
                where p.tenant_id = 'default' and p.key = ? and d.status = 'LIVE' order by d.id desc limit 1
                """, rs -> rs.next() ? rs.getInt(1) : null, key);
    }

    private ApprovalView approval(long versionId) {
        return jdbc.query("""
                select id, status, maker_id, checker_id, maker_comment, checker_comment, submitted_at::text, decided_at::text
                from approval_request where version_id = ? order by id desc limit 1
                """, rs -> rs.next() ? new ApprovalView(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8)) : null, versionId);
    }

    private SimulationResult testRun(long versionId) {
        String s = jdbc.query("select summary::text from simulation_run where version_id = ? order by id desc limit 1",
                rs -> rs.next() ? rs.getString(1) : null, versionId);
        return s == null ? null : json.readValue(s, SimulationResult.class);
    }

    private void audit(String user, String action, String key, long versionId, Map<String, Object> details) {
        jdbc.update("insert into audit_event (actor_id, action, entity, entity_id, version_id, details) values (?, ?, 'PROCESS', ?, ?, ?::jsonb)",
                user, action, key, versionId, json.writeValueAsString(details));
    }

    private List<String> knownRoles() {
        return jdbc.queryForList("select code from role_catalogue where tenant_id = 'default' and active", String.class);
    }

    static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
