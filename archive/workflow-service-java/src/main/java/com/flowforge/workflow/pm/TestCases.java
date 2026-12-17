package com.flowforge.workflow.pm;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.flowforge.workflow.pm.Conditions.Comparison;
import com.flowforge.workflow.pm.ProcessModel.Flow;

/**
 * Test cases derived from the decision rules (FR-006): one "main path" where every rule's first
 * comparison holds, then one case per variable with that variable on the other side of its boundary.
 */
public final class TestCases {

    public record TestCase(String name, Map<String, Object> variables) {
    }

    private static final int MAX = 8;

    private TestCases() {
    }

    public static List<TestCase> derive(ProcessModel pm) {
        Map<String, Comparison> first = new LinkedHashMap<>();
        for (Flow f : pm.flowsOrEmpty()) {
            for (Comparison c : Conditions.parse(f.condition())) {
                first.putIfAbsent(c.variable(), c);
            }
        }
        Map<String, Object> main = baseline(pm);
        List<TestCase> cases = new ArrayList<>();
        cases.add(new TestCase("Main path", main));
        for (Comparison c : first.values()) {
            if (cases.size() >= MAX) {
                break;
            }
            Map<String, Object> vars = new LinkedHashMap<>(main);
            Object other = c.pick(false);
            vars.put(c.variable(), other);
            cases.add(new TestCase(humanise(c.variable()) + " = " + other, vars));
        }
        return cases;
    }

    /** Values that make the first comparison of every variable true. */
    public static Map<String, Object> baseline(ProcessModel pm) {
        Map<String, Object> vars = new LinkedHashMap<>();
        for (Flow f : pm.flowsOrEmpty()) {
            for (Comparison c : Conditions.parse(f.condition())) {
                vars.putIfAbsent(c.variable(), c.pick(true));
            }
        }
        return vars;
    }

    /** camelCase key → "Camel case" label. */
    public static String humanise(String key) {
        String s = key.replaceAll("([a-z0-9])([A-Z])", "$1 $2").replace('_', ' ').toLowerCase();
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
