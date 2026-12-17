package com.flowforge.workflow.pm;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.ProcessModel.Step;

/** Plain-language list of what changed between two versions (FR-005 "show me what changed"). */
public final class ModelDiff {

    public enum Kind { ADDED, REMOVED, CHANGED }

    public record Change(Kind kind, String stepId, String text) {
    }

    private ModelDiff() {
    }

    public static List<Change> compare(ProcessModel before, ProcessModel after) {
        List<Change> out = new ArrayList<>();
        if (before == null || after == null) {
            return out;
        }
        Map<String, Step> a = index(before);
        Map<String, Step> b = index(after);
        for (Step s : b.values()) {
            Step old = a.get(s.id());
            if (old == null) {
                out.add(new Change(Kind.ADDED, s.id(), "Added \"" + s.nameEn() + "\"" + who(s)));
                continue;
            }
            if (!Objects.equals(old.nameEn(), s.nameEn())) {
                out.add(new Change(Kind.CHANGED, s.id(), "Renamed \"" + old.nameEn() + "\" to \"" + s.nameEn() + "\""));
            }
            if (!Objects.equals(old.role(), s.role())) {
                out.add(new Change(Kind.CHANGED, s.id(), "\"" + s.nameEn() + "\" is now done by " + label(s.role())));
            }
            if (!Objects.equals(old.slaDays(), s.slaDays())) {
                out.add(new Change(Kind.CHANGED, s.id(), "\"" + s.nameEn() + "\" time limit: " + days(old.slaDays()) + " → " + days(s.slaDays())));
            }
            if (!Objects.equals(fieldKeys(old), fieldKeys(s))) {
                out.add(new Change(Kind.CHANGED, s.id(), "\"" + s.nameEn() + "\" form fields changed"));
            }
        }
        for (Step s : a.values()) {
            if (!b.containsKey(s.id())) {
                out.add(new Change(Kind.REMOVED, s.id(), "Removed \"" + s.nameEn() + "\""));
            }
        }
        Set<String> fa = flows(before);
        Set<String> fb = flows(after);
        long addedFlows = fb.stream().filter(f -> !fa.contains(f)).count();
        long removedFlows = fa.stream().filter(f -> !fb.contains(f)).count();
        if (addedFlows + removedFlows > 0 && out.isEmpty()) {
            out.add(new Change(Kind.CHANGED, null, "Connections or rules changed (" + addedFlows + " new, " + removedFlows + " removed)"));
        }
        return out;
    }

    private static Map<String, Step> index(ProcessModel pm) {
        Map<String, Step> m = new LinkedHashMap<>();
        pm.stepsOrEmpty().forEach(s -> m.put(s.id(), s));
        return m;
    }

    private static Set<String> flows(ProcessModel pm) {
        return pm.flowsOrEmpty().stream().map(ModelDiff::flowKey).collect(Collectors.toSet());
    }

    private static String flowKey(Flow f) {
        return f.source() + "→" + f.target() + "|" + Objects.toString(f.condition(), "");
    }

    private static List<String> fieldKeys(Step s) {
        return s.formOrEmpty().stream().map(ProcessModel.FormField::key).toList();
    }

    private static String who(Step s) {
        return s.role() == null ? "" : " (" + label(s.role()) + ")";
    }

    private static String label(String role) {
        if (role == null) {
            return "nobody";
        }
        String r = role.replace('_', ' ').toLowerCase();
        return Character.toUpperCase(r.charAt(0)) + r.substring(1);
    }

    private static String days(Integer d) {
        return d == null || d == 0 ? "none" : d + (d == 1 ? " day" : " days");
    }
}
