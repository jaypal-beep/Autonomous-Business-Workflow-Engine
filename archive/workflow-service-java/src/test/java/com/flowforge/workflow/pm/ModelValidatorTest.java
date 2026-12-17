package com.flowforge.workflow.pm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.ProcessModel.Step;
import com.flowforge.workflow.pm.ProcessModel.StepType;

class ModelValidatorTest {

    static final List<String> ROLES = List.of("APPLICANT", "CLERK", "HEALTH_INSPECTOR", "SECTION_OFFICER", "FIRE_OFFICER");
    final ModelValidator validator = new ModelValidator();

    @Test
    void demoModelHasNoErrors() {
        List<Issue> issues = validator.validate(TestModels.tradeLicence(), ROLES);
        assertTrue(issues.stream().noneMatch(i -> i.severity() == Issue.Severity.ERROR), issues.toString());
    }

    @Test
    void reportsUnknownRoleMissingRoleAndDeadEnd() {
        ProcessModel pm = TestModels.tradeLicence();
        List<Step> steps = new ArrayList<>(pm.steps());
        steps.replaceAll(s -> s.id().equals("inspect")
                ? new Step(s.id(), s.type(), s.nameEn(), null, "TOWN_PLANNER", 3, null) : s);
        steps.add(new Step("orphan", StepType.USER_TASK, "Orphan step", null, null, null, null));
        ProcessModel broken = new ProcessModel(pm.key(), pm.nameEn(), null, steps, pm.flows());

        List<String> codes = validator.validate(broken, ROLES).stream().map(Issue::code).toList();
        assertTrue(codes.contains("V-08"), codes.toString());   // unknown role
        assertTrue(codes.contains("V-07"), codes.toString());   // nobody assigned
        assertTrue(codes.contains("V-06"), codes.toString());   // unreachable / no next step
    }

    @Test
    void rejectsUnsafeConditionAndDecisionWithOneOutcome() {
        ProcessModel pm = new ProcessModel("p", "P", null,
                List.of(new Step("s", StepType.START, "Start", null, null, null, null),
                        new Step("d", StepType.DECISION, "Check", null, null, null, null),
                        new Step("e", StepType.END, "End", null, null, null, null)),
                List.of(new Flow("s", "d", null, null), new Flow("d", "e", "${''.getClass()}", null)));
        List<String> codes = validator.validate(pm, ROLES).stream().map(Issue::code).toList();
        assertTrue(codes.contains("V-11"), codes.toString());
        assertTrue(codes.contains("V-10"), codes.toString());
    }

    @Test
    void requiresExactlyOneStart() {
        ProcessModel pm = new ProcessModel("p", "P", null,
                List.of(new Step("e", StepType.END, "End", null, null, null, null)), List.of());
        assertEquals(1, validator.validate(pm, ROLES).stream().filter(i -> i.code().equals("V-04")).count());
    }
}
