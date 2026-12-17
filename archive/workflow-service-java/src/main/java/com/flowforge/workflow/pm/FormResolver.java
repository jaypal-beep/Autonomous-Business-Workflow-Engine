package com.flowforge.workflow.pm;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.flowforge.workflow.pm.Conditions.Comparison;
import com.flowforge.workflow.pm.ProcessModel.FormField;
import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.ProcessModel.Step;
import com.flowforge.workflow.pm.ProcessModel.StepType;

/**
 * The form a task shows: the step's own fields, plus any value the very next decision needs that no form
 * in the workflow collects (e.g. the clerk's "Documents complete?" yes/no). Without it the rule could never be met.
 */
public final class FormResolver {

    private FormResolver() {
    }

    public static List<FormField> fieldsFor(ProcessModel pm, String stepId) {
        Step step = pm.stepsOrEmpty().stream().filter(s -> s.id().equals(stepId)).findFirst().orElse(null);
        if (step == null) {
            return List.of();
        }
        List<FormField> fields = new ArrayList<>(step.formOrEmpty());
        Set<String> collected = new HashSet<>();
        pm.stepsOrEmpty().forEach(s -> s.formOrEmpty().forEach(f -> collected.add(f.key())));
        Set<String> added = new HashSet<>();
        for (String decision : nextDecisions(pm, stepId, new HashSet<>())) {
            for (Flow f : pm.flowsOrEmpty()) {
                if (!f.source().equals(decision)) {
                    continue;
                }
                for (Comparison c : Conditions.parse(f.condition())) {
                    if (!collected.contains(c.variable()) && added.add(c.variable())) {
                        String type = switch (c.type()) {
                            case BOOLEAN -> "boolean";
                            case NUMBER -> "number";
                            case TEXT -> "text";
                        };
                        fields.add(new FormField(c.variable(), decisionLabel(pm, decision, c.variable()), null, type, true));
                    }
                }
            }
        }
        return fields;
    }

    /** Decisions reached from a step without passing through another task (decisions can chain). */
    private static List<String> nextDecisions(ProcessModel pm, String from, Set<String> seen) {
        List<String> out = new ArrayList<>();
        for (Flow f : pm.flowsOrEmpty()) {
            if (!f.source().equals(from) || !seen.add(f.target())) {
                continue;
            }
            pm.stepsOrEmpty().stream().filter(s -> s.id().equals(f.target()) && s.type() == StepType.DECISION)
                    .findFirst().ifPresent(d -> {
                        out.add(d.id());
                        out.addAll(nextDecisions(pm, d.id(), seen));
                    });
        }
        return out;
    }

    private static String decisionLabel(ProcessModel pm, String decisionId, String variable) {
        long varsInDecision = pm.flowsOrEmpty().stream().filter(f -> f.source().equals(decisionId))
                .flatMap(f -> Conditions.parse(f.condition()).stream()).map(Comparison::variable).distinct().count();
        if (varsInDecision == 1) {
            return pm.stepsOrEmpty().stream().filter(s -> s.id().equals(decisionId)).map(Step::nameEn).findFirst()
                    .orElse(TestCases.humanise(variable));
        }
        return TestCases.humanise(variable);
    }
}
