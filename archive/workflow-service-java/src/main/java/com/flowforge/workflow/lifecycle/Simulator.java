package com.flowforge.workflow.lifecycle;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.flowable.common.engine.impl.identity.Authentication;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RepositoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.engine.history.HistoricActivityInstance;
import org.flowable.engine.history.HistoricProcessInstance;
import org.flowable.engine.repository.Deployment;
import org.flowable.task.api.Task;
import org.springframework.stereotype.Component;

import com.flowforge.workflow.lifecycle.SimulationResult.CaseResult;
import com.flowforge.workflow.lifecycle.SimulationResult.PathStep;
import com.flowforge.workflow.pm.ProcessModel;
import com.flowforge.workflow.pm.ProcessModel.Step;
import com.flowforge.workflow.pm.ProcessModel.StepType;
import com.flowforge.workflow.pm.TestCases;
import com.flowforge.workflow.pm.TestCases.TestCase;

/**
 * Runs test cases on the real engine (FR-006). The workflow is deployed under a separate tenant that live
 * applications never use, each case is driven to an end, and the deployment is deleted afterwards.
 */
@Component
public class Simulator {

    static final String TENANT = "ff-sim";
    private static final String TEST_APPLICANT = "test-applicant";
    private static final int MAX_STEPS = 30;

    private final RepositoryService repository;
    private final RuntimeService runtime;
    private final TaskService tasks;
    private final HistoryService history;

    public Simulator(RepositoryService repository, RuntimeService runtime, TaskService tasks, HistoryService history) {
        this.repository = repository;
        this.runtime = runtime;
        this.tasks = tasks;
        this.history = history;
    }

    public SimulationResult run(ProcessModel pm, String bpmnXml, String user) {
        Map<String, Step> steps = new HashMap<>();
        pm.stepsOrEmpty().forEach(s -> steps.put(s.id(), s));
        Map<String, Object> baseline = TestCases.baseline(pm);

        Deployment d = repository.createDeployment().name("test:" + pm.key()).tenantId(TENANT)
                .addString(pm.key() + ".bpmn20.xml", bpmnXml).deploy();
        List<CaseResult> results = new ArrayList<>();
        Set<String> reached = new LinkedHashSet<>();
        try {
            for (TestCase tc : TestCases.derive(pm)) {
                results.add(runCase(pm, tc, baseline, steps, reached));
            }
        } finally {
            repository.deleteDeployment(d.getId(), true);
        }

        List<String> notReached = pm.stepsOrEmpty().stream().filter(s -> !reached.contains(s.id())).map(Step::nameEn).toList();
        boolean passed = results.stream().allMatch(CaseResult::passed);
        return new SimulationResult(passed ? "PASSED" : "FAILED", steps.size(), steps.size() - notReached.size(), notReached,
                results, OffsetDateTime.now().toString(), user);
    }

    private CaseResult runCase(ProcessModel pm, TestCase tc, Map<String, Object> baseline, Map<String, Step> steps,
                               Set<String> reached) {
        String pid;
        try {
            Authentication.setAuthenticatedUserId(TEST_APPLICANT);
            pid = runtime.startProcessInstanceByKeyAndTenantId("ff_" + pm.key(), tc.variables(), TENANT).getId();
        } catch (RuntimeException e) {
            return new CaseResult(tc.name(), tc.variables(), List.of(), null, false, "The workflow could not start: " + rootMessage(e));
        } finally {
            Authentication.setAuthenticatedUserId(null);
        }
        List<PathStep> path = new ArrayList<>();
        Map<String, Integer> visits = new HashMap<>();
        String problem = null;
        for (int i = 0; i < MAX_STEPS; i++) {
            List<Task> open = tasks.createTaskQuery().processInstanceId(pid).list();
            if (open.isEmpty()) {
                break;
            }
            Task t = open.get(0);
            Step s = steps.get(t.getTaskDefinitionKey());
            path.add(new PathStep(t.getTaskDefinitionKey(), s == null ? t.getName() : s.nameEn(), s == null ? null : s.role()));
            if (s != null && s.role() != null && !"APPLICANT".equals(s.role())
                    && tasks.getIdentityLinksForTask(t.getId()).stream().noneMatch(l -> s.role().equals(l.getGroupId()))) {
                problem = "\"" + s.nameEn() + "\" is not offered to " + s.role();
            }
            // A step seen twice means a loop (e.g. sent back for corrections): the second time, the
            // case behaves like the main path so the application can move on.
            if (visits.merge(t.getTaskDefinitionKey(), 1, Integer::sum) > 1) {
                runtime.setVariables(pid, baseline);
            }
            try {
                tasks.complete(t.getId());
            } catch (RuntimeException e) {
                problem = "Stopped after \"" + path.get(path.size() - 1).name() + "\": " + rootMessage(e);
                break;
            }
        }
        for (HistoricActivityInstance a : history.createHistoricActivityInstanceQuery().processInstanceId(pid).list()) {
            reached.add(a.getActivityId());
        }
        HistoricProcessInstance h = history.createHistoricProcessInstanceQuery().processInstanceId(pid).singleResult();
        boolean ended = h != null && h.getEndTime() != null;
        if (!ended) {
            runtime.deleteProcessInstance(pid, "test finished");
            if (problem == null) {
                problem = "The application did not finish within " + MAX_STEPS + " steps (endless loop?).";
            }
        }
        String endedAt = ended && h.getEndActivityId() != null && steps.containsKey(h.getEndActivityId())
                && steps.get(h.getEndActivityId()).type() == StepType.END ? steps.get(h.getEndActivityId()).nameEn() : null;
        boolean passed = ended && problem == null;
        return new CaseResult(tc.name(), tc.variables(), path, endedAt, passed,
                passed ? "Finished at \"" + endedAt + "\"" : problem);
    }

    private static String rootMessage(Throwable e) {
        Throwable t = e;
        while (t.getCause() != null && t.getCause() != t) {
            t = t.getCause();
        }
        String m = t.getMessage();
        return m == null ? t.getClass().getSimpleName() : (m.length() > 160 ? m.substring(0, 160) + "…" : m);
    }
}
