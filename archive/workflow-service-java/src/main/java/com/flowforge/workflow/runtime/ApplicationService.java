package com.flowforge.workflow.runtime;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Year;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.ConcurrentHashMap;

import org.flowable.common.engine.impl.identity.Authentication;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.history.HistoricProcessInstance;
import org.flowable.engine.runtime.ProcessInstance;
import org.flowable.identitylink.api.IdentityLink;
import org.flowable.task.api.Task;
import org.flowable.task.api.TaskQuery;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowforge.workflow.api.ApiErrors.Conflict;
import com.flowforge.workflow.api.ApiErrors.Forbidden;
import com.flowforge.workflow.pm.FormResolver;
import com.flowforge.workflow.pm.ProcessModel;
import com.flowforge.workflow.pm.ProcessModel.FormField;
import com.flowforge.workflow.pm.ProcessModel.Step;

import tools.jackson.databind.ObjectMapper;

/** Live services: start an application, work the task inbox, follow your applications (FR-009, FR-010). */
@Service
public class ApplicationService {

    public record LiveService(String key, String name, String nameGu, int version) {
    }

    public record Started(String applicationId, String reference) {
    }

    public record TaskItem(String id, String stepId, String name, String role, String processKey, String processName,
                           String reference, Date createdAt, Date dueAt, boolean overdue, String assignee) {
    }

    public record DataItem(String key, String label, Object value) {
    }

    public record TaskDetail(TaskItem task, List<FormField> fields, List<DataItem> application) {
    }

    public record ApplicationItem(String id, String reference, String processName, Date startedAt, boolean finished,
                                  String where, Date endedAt) {
    }

    private record Live(long versionId, int number, ProcessModel model) {
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final RepositoryService repository;
    private final RuntimeService runtime;
    private final TaskService tasks;
    private final HistoryService history;
    /** Engine deployment id → model; deployments never change, so this is safe to keep. */
    private final Map<String, Live> byDeployment = new ConcurrentHashMap<>();

    public ApplicationService(JdbcTemplate jdbc, ObjectMapper json, RepositoryService repository, RuntimeService runtime,
                              TaskService tasks, HistoryService history) {
        this.jdbc = jdbc;
        this.json = json;
        this.repository = repository;
        this.runtime = runtime;
        this.tasks = tasks;
        this.history = history;
    }

    @Transactional(readOnly = true)
    public List<LiveService> liveServices() {
        return jdbc.query("""
                select p.key, p.name, v.pm_json->>'name_gu', v.number
                from deployment d join process_version v on v.id = d.version_id join process p on p.id = v.process_id
                where d.status = 'LIVE' and p.tenant_id = 'default' order by p.name
                """, (rs, i) -> new LiveService(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4)));
    }

    @Transactional
    public Started start(String key, String user) {
        String name = jdbc.query("""
                select p.name from deployment d join process_version v on v.id = d.version_id join process p on p.id = v.process_id
                where d.status = 'LIVE' and p.tenant_id = 'default' and p.key = ?
                """, rs -> rs.next() ? rs.getString(1) : null, key);
        if (name == null) {
            throw new NoSuchElementException("This service is not live.");
        }
        long seq = jdbc.queryForObject("select nextval('application_ref_seq')", Long.class);
        String reference = "%s-%d-%05d".formatted(initials(name), Year.now().getValue(), seq);
        ProcessInstance pi;
        try {
            Authentication.setAuthenticatedUserId(user);
            pi = runtime.startProcessInstanceByKey("ff_" + key, reference);
        } finally {
            Authentication.setAuthenticatedUserId(null);
        }
        audit(user, "START", key, Map.of("reference", reference, "instance", pi.getId()));
        return new Started(pi.getId(), reference);
    }

    @Transactional(readOnly = true)
    public List<TaskItem> inbox(String user, List<String> groups) {
        TaskQuery q = tasks.createTaskQuery().active().taskWithoutTenantId();
        q = groups.isEmpty() ? q.taskAssignee(user) : q.or().taskAssignee(user).taskCandidateGroupIn(groups).endOr();
        return q.orderByTaskCreateTime().desc().listPage(0, 200).stream().map(this::item).toList();
    }

    @Transactional(readOnly = true)
    public TaskDetail detail(String taskId, String user, List<String> groups) {
        Task t = allowed(taskId, user, groups);
        Live live = live(t.getProcessDefinitionId());
        Map<String, Object> vars = runtime.getVariables(t.getProcessInstanceId());
        List<DataItem> data = new ArrayList<>();
        Map<String, String> labels = new LinkedHashMap<>();
        live.model().stepsOrEmpty().forEach(s -> FormResolver.fieldsFor(live.model(), s.id())
                .forEach(f -> labels.putIfAbsent(f.key(), f.labelEn())));
        labels.forEach((k, label) -> {
            if (vars.containsKey(k)) {
                data.add(new DataItem(k, label, vars.get(k)));
            }
        });
        return new TaskDetail(item(t), FormResolver.fieldsFor(live.model(), t.getTaskDefinitionKey()), data);
    }

    @Transactional
    public void complete(String taskId, Map<String, Object> values, String user, List<String> groups) {
        Task t = allowed(taskId, user, groups);
        Live live = live(t.getProcessDefinitionId());
        Map<String, Object> vars = new LinkedHashMap<>();
        for (FormField f : FormResolver.fieldsFor(live.model(), t.getTaskDefinitionKey())) {
            Object raw = values == null ? null : values.get(f.key());
            Object v = coerce(f, raw);
            if (v == null && f.required()) {
                throw new IllegalArgumentException("\"" + f.labelEn() + "\" is required.");
            }
            if (v != null) {
                vars.put(f.key(), v);
            }
        }
        if (t.getAssignee() == null) {
            tasks.claim(t.getId(), user);
        }
        tasks.complete(t.getId(), vars);
        audit(user, "COMPLETE_TASK", t.getTaskDefinitionKey(), Map.of("instance", t.getProcessInstanceId(), "fields", vars.keySet()));
    }

    @Transactional(readOnly = true)
    public List<ApplicationItem> mine(String user) {
        List<ApplicationItem> out = new ArrayList<>();
        for (HistoricProcessInstance h : history.createHistoricProcessInstanceQuery().startedBy(user).processInstanceWithoutTenantId()
                .orderByProcessInstanceStartTime().desc().listPage(0, 100)) {
            Live live = live(h.getProcessDefinitionId());
            boolean finished = h.getEndTime() != null;
            String where;
            if (finished) {
                where = stepName(live, h.getEndActivityId());
            } else {
                where = tasks.createTaskQuery().processInstanceId(h.getId()).list().stream()
                        .map(t -> stepName(live, t.getTaskDefinitionKey()) + roleSuffix(live, t.getTaskDefinitionKey()))
                        .reduce((a, b) -> a + ", " + b).orElse("Processing");
            }
            out.add(new ApplicationItem(h.getId(), h.getBusinessKey(), live.model().nameEn(), h.getStartTime(), finished, where, h.getEndTime()));
        }
        return out;
    }

    // ---------------------------------------------------------------------------------------------

    private Task allowed(String taskId, String user, List<String> groups) {
        Task t = tasks.createTaskQuery().taskId(taskId).taskWithoutTenantId().singleResult();
        if (t == null) {
            throw new NoSuchElementException("This task is already done or does not exist.");
        }
        if (t.getAssignee() != null) {
            if (!t.getAssignee().equals(user)) {
                throw new Forbidden("This task is assigned to someone else.");
            }
            return t;
        }
        boolean inGroup = tasks.getIdentityLinksForTask(t.getId()).stream().map(IdentityLink::getGroupId)
                .anyMatch(g -> g != null && groups.contains(g));
        if (!inGroup) {
            throw new Forbidden("This task is for another team.");
        }
        return t;
    }

    private TaskItem item(Task t) {
        Live live = live(t.getProcessDefinitionId());
        Step s = step(live, t.getTaskDefinitionKey());
        String reference = runtime.createProcessInstanceQuery().processInstanceId(t.getProcessInstanceId()).singleResult().getBusinessKey();
        boolean overdue = t.getDueDate() != null && t.getDueDate().before(new Date());
        return new TaskItem(t.getId(), t.getTaskDefinitionKey(), s == null ? t.getName() : s.nameEn(), s == null ? null : s.role(),
                live.model().key(), live.model().nameEn(), reference, t.getCreateTime(), t.getDueDate(), overdue, t.getAssignee());
    }

    private Live live(String processDefinitionId) {
        String deploymentId = repository.getProcessDefinition(processDefinitionId).getDeploymentId();
        return byDeployment.computeIfAbsent(deploymentId, id -> {
            Live l = jdbc.query("""
                    select v.id, v.number, v.pm_json::text from deployment d join process_version v on v.id = d.version_id
                    where d.engine_deployment_id = ?
                    """, rs -> rs.next() ? new Live(rs.getLong(1), rs.getInt(2), json.readValue(rs.getString(3), ProcessModel.class)) : null, id);
            if (l == null) {
                throw new Conflict("This application belongs to a workflow version FlowForge did not deploy.");
            }
            return l;
        });
    }

    private static Step step(Live live, String stepId) {
        return live.model().stepsOrEmpty().stream().filter(s -> s.id().equals(stepId)).findFirst().orElse(null);
    }

    private static String stepName(Live live, String stepId) {
        Step s = step(live, stepId);
        return s == null ? String.valueOf(stepId) : s.nameEn();
    }

    private static String roleSuffix(Live live, String stepId) {
        Step s = step(live, stepId);
        if (s == null || s.role() == null) {
            return "";
        }
        return "APPLICANT".equals(s.role()) ? " (waiting for you)" : " (" + s.role().replace('_', ' ').toLowerCase() + ")";
    }

    /** Form value → engine variable of the field's type; null when empty. */
    static Object coerce(FormField f, Object raw) {
        if (raw == null || (raw instanceof String s && s.isBlank())) {
            return null;
        }
        String type = f.type() == null ? "text" : f.type();
        try {
            return switch (type) {
                case "number" -> {
                    BigDecimal n = raw instanceof Number num ? new BigDecimal(num.toString()) : new BigDecimal(raw.toString().trim());
                    yield n.stripTrailingZeros().scale() <= 0 ? (Object) n.longValueExact() : n.doubleValue();
                }
                case "boolean" -> raw instanceof Boolean b ? b : switch (raw.toString().trim().toLowerCase()) {
                    case "true", "yes" -> Boolean.TRUE;
                    case "false", "no" -> Boolean.FALSE;
                    default -> throw new IllegalArgumentException();
                };
                case "date" -> LocalDate.parse(raw.toString().trim()).toString();
                default -> {
                    String s = raw.toString();
                    if (s.length() > 2000) {
                        throw new IllegalArgumentException();
                    }
                    yield s;
                }
            };
        } catch (IllegalArgumentException | ArithmeticException | DateTimeParseException e) {
            throw new IllegalArgumentException("\"" + f.labelEn() + "\" is not a valid " + type + ".");
        }
    }

    private static String initials(String name) {
        StringBuilder b = new StringBuilder();
        for (String w : name.split("[^A-Za-z]+")) {
            if (!w.isEmpty() && b.length() < 3) {
                b.append(Character.toUpperCase(w.charAt(0)));
            }
        }
        return b.isEmpty() ? "APP" : b.toString();
    }

    private void audit(String user, String action, String entityId, Map<String, Object> details) {
        jdbc.update("insert into audit_event (actor_id, action, entity, entity_id, details) values (?, ?, 'APPLICATION', ?, ?::jsonb)",
                user, action, entityId, json.writeValueAsString(details));
    }
}
