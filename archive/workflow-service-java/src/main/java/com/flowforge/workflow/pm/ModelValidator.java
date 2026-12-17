package com.flowforge.workflow.pm;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.ProcessModel.Step;
import com.flowforge.workflow.pm.ProcessModel.StepType;

/** Structural checks (SRS FR-004, V-01..V-12). Messages are written for process owners, not developers. */
@Component
public class ModelValidator {

    private static final Pattern ID = Pattern.compile("[A-Za-z][A-Za-z0-9_]{0,63}");

    public List<Issue> validate(ProcessModel pm, Collection<String> knownRoles) {
        List<Issue> issues = new ArrayList<>();
        if (pm.key() == null || !ID.matcher(pm.key()).matches()) {
            issues.add(Issue.error("V-01", null, "The workflow needs a short name made of letters, numbers or _."));
        }

        Map<String, Step> steps = new HashMap<>();
        for (Step s : pm.stepsOrEmpty()) {
            if (s.id() == null || !ID.matcher(s.id()).matches()) {
                issues.add(Issue.error("V-02", s.id(), "Step \"" + s.nameEn() + "\" has an invalid id."));
            } else if (steps.putIfAbsent(s.id(), s) != null) {
                issues.add(Issue.error("V-02", s.id(), "Two steps share the id \"" + s.id() + "\"."));
            }
            if (s.type() == null) {
                issues.add(Issue.error("V-03", s.id(), "Step \"" + s.id() + "\" has no type."));
            }
            if (s.type() == StepType.USER_TASK) {
                if (s.role() == null || s.role().isBlank()) {
                    issues.add(Issue.error("V-07", s.id(), "\"" + s.nameEn() + "\" has nobody assigned. Choose who does this step."));
                } else if (!knownRoles.isEmpty() && !knownRoles.contains(s.role())) {
                    issues.add(Issue.error("V-08", s.id(), "Role \"" + s.role() + "\" does not exist in this department."));
                }
                if (s.slaDays() == null) {
                    issues.add(Issue.warning("V-09", s.id(), "\"" + s.nameEn() + "\" has no time limit."));
                }
            }
        }

        long starts = steps.values().stream().filter(s -> s.type() == StepType.START).count();
        long ends = steps.values().stream().filter(s -> s.type() == StepType.END).count();
        if (starts != 1) {
            issues.add(Issue.error("V-04", null, "A workflow needs exactly one start (found " + starts + ")."));
        }
        if (ends < 1) {
            issues.add(Issue.error("V-04", null, "A workflow needs at least one end."));
        }

        Map<String, List<Flow>> out = new HashMap<>();
        Map<String, List<Flow>> in = new HashMap<>();
        for (Flow f : pm.flowsOrEmpty()) {
            boolean ok = true;
            if (!steps.containsKey(f.source())) {
                issues.add(Issue.error("V-05", f.source(), "A connection starts at unknown step \"" + f.source() + "\"."));
                ok = false;
            }
            if (!steps.containsKey(f.target())) {
                issues.add(Issue.error("V-05", f.target(), "A connection goes to unknown step \"" + f.target() + "\"."));
                ok = false;
            }
            if (f.condition() != null && !f.condition().isBlank() && !ConditionParser.isSafe(f.condition())) {
                issues.add(Issue.error("V-11", f.source(), "Condition \"" + f.condition() + "\" is not a simple comparison."));
            }
            if (ok) {
                out.computeIfAbsent(f.source(), k -> new ArrayList<>()).add(f);
                in.computeIfAbsent(f.target(), k -> new ArrayList<>()).add(f);
            }
        }

        for (Step s : steps.values()) {
            List<Flow> outs = out.getOrDefault(s.id(), List.of());
            List<Flow> ins = in.getOrDefault(s.id(), List.of());
            if (s.type() != StepType.END && outs.isEmpty()) {
                issues.add(Issue.error("V-06", s.id(), "\"" + s.nameEn() + "\" has no next step."));
            }
            if (s.type() == StepType.END && !outs.isEmpty()) {
                issues.add(Issue.error("V-06", s.id(), "End \"" + s.nameEn() + "\" cannot lead anywhere."));
            }
            if (s.type() != StepType.START && ins.isEmpty()) {
                issues.add(Issue.error("V-06", s.id(), "Nothing leads to \"" + s.nameEn() + "\"."));
            }
            if (s.type() == StepType.START && !ins.isEmpty()) {
                issues.add(Issue.error("V-06", s.id(), "Nothing can lead back into the start."));
            }
            if (s.type() == StepType.DECISION) {
                if (outs.size() < 2) {
                    issues.add(Issue.error("V-10", s.id(), "Decision \"" + s.nameEn() + "\" needs at least two outcomes."));
                }
                long unconditioned = outs.stream().filter(f -> f.condition() == null || f.condition().isBlank()).count();
                if (unconditioned > 1) {
                    issues.add(Issue.error("V-10", s.id(), "Decision \"" + s.nameEn() + "\" has outcomes without a rule."));
                }
            } else if (outs.size() > 1) {
                issues.add(Issue.warning("V-12", s.id(), "\"" + s.nameEn() + "\" has several next steps. Did you mean a decision?"));
            }
        }

        // Reachability: every step reachable from the start, and every step can reach an end.
        steps.values().stream().filter(s -> s.type() == StepType.START).findFirst().ifPresent(start -> {
            Set<String> reached = walk(start.id(), out, true);
            Set<String> ends2 = new HashSet<>();
            steps.values().stream().filter(s -> s.type() == StepType.END).forEach(e -> ends2.addAll(walk(e.id(), in, false)));
            for (Step s : steps.values()) {
                if (!reached.contains(s.id()) && s.type() != StepType.START) {
                    issues.add(Issue.error("V-06", s.id(), "\"" + s.nameEn() + "\" can never be reached."));
                } else if (!ends2.contains(s.id()) && s.type() != StepType.END) {
                    issues.add(Issue.error("V-06", s.id(), "From \"" + s.nameEn() + "\" the application can never finish."));
                }
            }
        });
        return issues;
    }

    private static Set<String> walk(String from, Map<String, List<Flow>> edges, boolean forward) {
        Set<String> seen = new HashSet<>();
        Deque<String> todo = new ArrayDeque<>(List.of(from));
        while (!todo.isEmpty()) {
            String id = todo.pop();
            if (seen.add(id)) {
                edges.getOrDefault(id, List.of()).forEach(f -> todo.push(forward ? f.target() : f.source()));
            }
        }
        return seen;
    }

    public static boolean hasErrors(List<Issue> issues) {
        return issues.stream().anyMatch(i -> i.severity() == Issue.Severity.ERROR);
    }
}
