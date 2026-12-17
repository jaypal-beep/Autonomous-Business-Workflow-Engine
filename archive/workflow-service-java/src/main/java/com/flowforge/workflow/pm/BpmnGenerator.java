package com.flowforge.workflow.pm;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.ProcessModel.Step;
import com.flowforge.workflow.pm.ProcessModel.StepType;

/**
 * Process Model → executable BPMN 2.0 XML (Flowable dialect) with diagram layout for bpmn-js.
 * Deterministic: the same model always gives the same XML, so versions can be diffed and hashed.
 * Call only after {@link ModelValidator} reports no errors.
 */
@Component
public class BpmnGenerator {

    private static final int COL = 190;
    private static final int ROW = 140;
    private static final int X0 = 80;
    private static final int Y0 = 120;

    /** Process variable holding the user who started the application. */
    public static final String INITIATOR = "initiator";
    /** Role whose tasks are assigned to the initiator. */
    public static final String APPLICANT = "APPLICANT";

    private record Box(int cx, int cy, int w, int h) {
        int left() { return cx - w / 2; }
        int right() { return cx + w / 2; }
        int top() { return cy - h / 2; }
        int bottom() { return cy + h / 2; }
    }

    public String generate(ProcessModel pm) {
        Map<String, Step> steps = new LinkedHashMap<>();
        pm.stepsOrEmpty().forEach(s -> steps.put(s.id(), s));
        List<Flow> flows = pm.flowsOrEmpty();

        Map<String, List<Flow>> out = new LinkedHashMap<>();
        flows.forEach(f -> out.computeIfAbsent(f.source(), k -> new ArrayList<>()).add(f));

        Map<String, Box> boxes = layout(steps, out);
        String processId = "ff_" + pm.key();

        StringBuilder x = new StringBuilder(4096);
        x.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
         .append("<definitions xmlns=\"http://www.omg.org/spec/BPMN/20100524/MODEL\"")
         .append(" xmlns:bpmndi=\"http://www.omg.org/spec/BPMN/20100524/DI\"")
         .append(" xmlns:dc=\"http://www.omg.org/spec/DD/20100524/DC\"")
         .append(" xmlns:di=\"http://www.omg.org/spec/DD/20100524/DI\"")
         .append(" xmlns:flowable=\"http://flowable.org/bpmn\"")
         .append(" id=\"defs_").append(esc(pm.key())).append("\"")
         .append(" targetNamespace=\"https://flowforge.local/processes\">\n");
        x.append("  <process id=\"").append(esc(processId)).append("\" name=\"").append(esc(pm.nameEn()))
         .append("\" isExecutable=\"true\">\n");

        for (Step s : steps.values()) {
            String id = esc(s.id());
            String name = esc(s.nameEn());
            switch (s.type()) {
                case START -> x.append("    <startEvent id=\"").append(id).append("\" name=\"").append(name)
                        .append("\" flowable:initiator=\"").append(INITIATOR).append("\"/>\n");
                case END -> x.append("    <endEvent id=\"").append(id).append("\" name=\"").append(name).append("\"/>\n");
                case SERVICE_TASK -> x.append("    <serviceTask id=\"").append(id).append("\" name=\"").append(name)
                        .append("\" flowable:expression=\"${true}\"/>\n");
                case DECISION -> {
                    x.append("    <exclusiveGateway id=\"").append(id).append("\" name=\"").append(name).append("\"");
                    List<Flow> outs = out.getOrDefault(s.id(), List.of());
                    for (int i = 0; i < outs.size(); i++) {
                        if (isBlank(outs.get(i).condition())) {
                            x.append(" default=\"").append(esc(flowId(s.id(), i))).append("\"");
                            break;
                        }
                    }
                    x.append("/>\n");
                }
                case USER_TASK -> {
                    x.append("    <userTask id=\"").append(id).append("\" name=\"").append(name).append("\"");
                    if (APPLICANT.equals(s.role())) {
                        // The applicant's steps go back to the person who applied, not to every applicant.
                        x.append(" flowable:assignee=\"${").append(INITIATOR).append("}\"");
                    } else {
                        x.append(" flowable:candidateGroups=\"").append(esc(s.role())).append("\"");
                    }
                    x
                     .append(" flowable:formKey=\"").append(esc(pm.key() + ":" + s.id())).append("\"");
                    if (s.slaDays() != null && s.slaDays() > 0) {
                        x.append(" flowable:dueDate=\"P").append(s.slaDays()).append("D\"");
                    }
                    x.append("/>\n");
                }
            }
        }

        Map<String, String> flowIds = new HashMap<>();
        for (Map.Entry<String, List<Flow>> e : out.entrySet()) {
            List<Flow> outs = e.getValue();
            for (int i = 0; i < outs.size(); i++) {
                Flow f = outs.get(i);
                String fid = flowId(e.getKey(), i);
                flowIds.put(key(f), fid);
                x.append("    <sequenceFlow id=\"").append(esc(fid)).append("\" sourceRef=\"").append(esc(f.source()))
                 .append("\" targetRef=\"").append(esc(f.target())).append("\"");
                if (!isBlank(f.label())) {
                    x.append(" name=\"").append(esc(f.label())).append("\"");
                }
                String expr = steps.get(f.source()).type() == StepType.DECISION && !isBlank(f.condition())
                        ? ConditionParser.toExpression(f.condition())
                            .orElseThrow(() -> new IllegalArgumentException("Unsafe condition: " + f.condition()))
                        : null;
                if (expr == null) {
                    x.append("/>\n");
                } else {
                    x.append(">\n      <conditionExpression xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"")
                     .append(" xsi:type=\"tFormalExpression\"><![CDATA[").append(expr).append("]]></conditionExpression>\n")
                     .append("    </sequenceFlow>\n");
                }
            }
        }
        x.append("  </process>\n");

        // Diagram interchange (positions), so bpmn-js can render the model as-is.
        x.append("  <bpmndi:BPMNDiagram id=\"diagram_").append(esc(pm.key())).append("\">\n")
         .append("    <bpmndi:BPMNPlane id=\"plane_").append(esc(pm.key())).append("\" bpmnElement=\"")
         .append(esc(processId)).append("\">\n");
        for (Step s : steps.values()) {
            Box b = boxes.get(s.id());
            x.append("      <bpmndi:BPMNShape id=\"").append(esc(s.id())).append("_di\" bpmnElement=\"").append(esc(s.id())).append("\"");
            if (s.type() == StepType.DECISION) {
                x.append(" isMarkerVisible=\"true\"");
            }
            x.append(">\n        <dc:Bounds x=\"").append(b.left()).append("\" y=\"").append(b.top())
             .append("\" width=\"").append(b.w()).append("\" height=\"").append(b.h()).append("\"/>\n")
             .append("      </bpmndi:BPMNShape>\n");
        }
        int maxBottom = boxes.values().stream().mapToInt(Box::bottom).max().orElse(Y0);
        int backLane = 0;
        int skipLane = 0;
        for (Flow f : flows) {
            Box a = boxes.get(f.source());
            Box b = boxes.get(f.target());
            x.append("      <bpmndi:BPMNEdge id=\"").append(esc(flowIds.get(key(f)))).append("_di\" bpmnElement=\"")
             .append(esc(flowIds.get(key(f)))).append("\">\n");
            List<int[]> pts = new ArrayList<>();
            if (b.cx() > a.cx()) {                       // forward edge
                if (a.cy() == b.cy() && b.cx() - a.cx() > COL) {
                    // Skips a column on the same row: route above so it never crosses the steps in between.
                    int y = a.cy() - ROW / 2 - 10 * skipLane++;
                    pts.add(new int[] {a.cx(), a.top()});
                    pts.add(new int[] {a.cx(), y});
                    pts.add(new int[] {b.cx(), y});
                    pts.add(new int[] {b.cx(), b.top()});
                } else if (a.cy() == b.cy()) {
                    pts.add(new int[] {a.right(), a.cy()});
                    pts.add(new int[] {b.left(), b.cy()});
                } else if (steps.get(f.source()).type() == StepType.DECISION) {
                    pts.add(new int[] {a.cx(), b.cy() > a.cy() ? a.bottom() : a.top()});
                    pts.add(new int[] {a.cx(), b.cy()});
                    pts.add(new int[] {b.left(), b.cy()});
                } else {
                    int mid = (a.right() + b.left()) / 2;
                    pts.add(new int[] {a.right(), a.cy()});
                    pts.add(new int[] {mid, a.cy()});
                    pts.add(new int[] {mid, b.cy()});
                    pts.add(new int[] {b.left(), b.cy()});
                }
            } else {                                      // loop back: route below the diagram
                int y = maxBottom + 40 + 30 * backLane++;
                pts.add(new int[] {a.cx(), a.bottom()});
                pts.add(new int[] {a.cx(), y});
                pts.add(new int[] {b.cx(), y});
                pts.add(new int[] {b.cx(), b.bottom()});
            }
            for (int[] p : pts) {
                x.append("        <di:waypoint x=\"").append(p[0]).append("\" y=\"").append(p[1]).append("\"/>\n");
            }
            x.append("      </bpmndi:BPMNEdge>\n");
        }
        x.append("    </bpmndi:BPMNPlane>\n  </bpmndi:BPMNDiagram>\n</definitions>\n");
        return x.toString();
    }

    /** Columns by longest path from the start (loops ignored), rows in discovery order. */
    private Map<String, Box> layout(Map<String, Step> steps, Map<String, List<Flow>> out) {
        String start = steps.values().stream().filter(s -> s.type() == StepType.START)
                .map(Step::id).findFirst().orElseThrow();

        List<String> order = new ArrayList<>();
        Set<String> backEdges = new HashSet<>();
        dfs(start, out, new HashSet<>(), new HashSet<>(), order, backEdges);
        steps.keySet().stream().filter(id -> !order.contains(id)).forEach(order::add);

        // order is reverse post-order = topological order of the graph without back edges
        Map<String, Integer> col = new HashMap<>();
        order.forEach(id -> col.putIfAbsent(id, 0));
        for (String id : order) {
            for (Flow f : out.getOrDefault(id, List.of())) {
                if (!backEdges.contains(key(f))) {
                    col.merge(f.target(), col.get(id) + 1, Math::max);
                }
            }
        }
        Map<Integer, Integer> rowsUsed = new HashMap<>();
        Map<String, Box> boxes = new HashMap<>();
        for (String id : preorder(start, out, steps.keySet())) {
            int c = col.get(id);
            int r = rowsUsed.merge(c, 1, Integer::sum) - 1;
            int cx = X0 + c * COL;
            int cy = Y0 + r * ROW;
            boxes.put(id, switch (steps.get(id).type()) {
                case START, END -> new Box(cx, cy, 36, 36);
                case DECISION -> new Box(cx, cy, 50, 50);
                default -> new Box(cx, cy, 120, 80);
            });
        }
        return boxes;
    }

    private static void dfs(String id, Map<String, List<Flow>> out, Set<String> done, Set<String> onStack,
                            List<String> order, Set<String> backEdges) {
        onStack.add(id);
        for (Flow f : out.getOrDefault(id, List.of())) {
            if (onStack.contains(f.target())) {
                backEdges.add(key(f));
            } else if (!done.contains(f.target())) {
                dfs(f.target(), out, done, onStack, order, backEdges);
            }
        }
        onStack.remove(id);
        done.add(id);
        order.add(0, id);
    }

    /** Depth-first pre-order, so the first (main) branch takes row 0 in each column. */
    private static List<String> preorder(String start, Map<String, List<Flow>> out, Set<String> all) {
        List<String> seen = new ArrayList<>();
        ArrayList<String> stack = new ArrayList<>(List.of(start));
        while (!stack.isEmpty()) {
            String id = stack.remove(stack.size() - 1);
            if (seen.contains(id)) {
                continue;
            }
            seen.add(id);
            List<Flow> outs = out.getOrDefault(id, List.of());
            for (int i = outs.size() - 1; i >= 0; i--) {
                stack.add(outs.get(i).target());
            }
        }
        all.stream().filter(id -> !seen.contains(id)).forEach(seen::add);
        return seen;
    }

    private static String flowId(String source, int index) {
        return "flow_" + source + "_" + (index + 1);
    }

    private static String key(Flow f) {
        return f.source() + "->" + f.target() + "|" + f.condition();
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    static String esc(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) {
            switch (c) {
                case '&' -> b.append("&amp;");
                case '<' -> b.append("&lt;");
                case '>' -> b.append("&gt;");
                case '"' -> b.append("&quot;");
                case '\'' -> b.append("&apos;");
                default -> b.append(c);
            }
        }
        return b.toString();
    }
}
