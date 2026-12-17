using System.Text;

namespace FlowForge.Workflow.Model;

/// <summary>
/// Process Model → BPMN 2.0 XML with diagram layout, for bpmn-js and for export to other BPMN tools.
/// Deterministic: the same model always gives the same XML. Call only after <see cref="ModelValidator"/> passes.
/// </summary>
public static class BpmnGenerator
{
    private const int Col = 190, Row = 140, X0 = 80, Y0 = 120;

    private sealed record Box(int Cx, int Cy, int W, int H)
    {
        public int Left => Cx - W / 2;
        public int Right => Cx + W / 2;
        public int Top => Cy - H / 2;
        public int Bottom => Cy + H / 2;
    }

    public static string Generate(ProcessModel pm)
    {
        var steps = new Dictionary<string, Step>();
        foreach (var s in pm.StepList) steps[s.Id] = s;
        var flows = pm.FlowList;
        var outs = new Dictionary<string, List<Flow>>();
        foreach (var f in flows)
        {
            if (!outs.TryGetValue(f.Source, out var l)) outs[f.Source] = l = [];
            l.Add(f);
        }
        var boxes = Layout(steps, outs);
        var processId = "ff_" + pm.Key;

        var x = new StringBuilder(4096);
        x.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
         .Append("<definitions xmlns=\"http://www.omg.org/spec/BPMN/20100524/MODEL\"")
         .Append(" xmlns:bpmndi=\"http://www.omg.org/spec/BPMN/20100524/DI\"")
         .Append(" xmlns:dc=\"http://www.omg.org/spec/DD/20100524/DC\"")
         .Append(" xmlns:di=\"http://www.omg.org/spec/DD/20100524/DI\"")
         .Append(" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"")
         .Append(" id=\"defs_").Append(Esc(pm.Key)).Append('"')
         .Append(" targetNamespace=\"https://flowforge.local/processes\">\n");
        x.Append("  <process id=\"").Append(Esc(processId)).Append("\" name=\"").Append(Esc(pm.NameEn)).Append("\" isExecutable=\"true\">\n");

        foreach (var s in steps.Values)
        {
            var id = Esc(s.Id);
            var name = Esc(s.NameEn);
            switch (s.Type)
            {
                case StepType.Start:
                    x.Append("    <startEvent id=\"").Append(id).Append("\" name=\"").Append(name).Append("\"/>\n");
                    break;
                case StepType.End:
                    x.Append("    <endEvent id=\"").Append(id).Append("\" name=\"").Append(name).Append("\"/>\n");
                    break;
                case StepType.ServiceTask:
                    x.Append("    <serviceTask id=\"").Append(id).Append("\" name=\"").Append(name).Append("\"/>\n");
                    break;
                case StepType.Decision:
                    x.Append("    <exclusiveGateway id=\"").Append(id).Append("\" name=\"").Append(name).Append('"');
                    var o = outs.GetValueOrDefault(s.Id) ?? [];
                    for (var i = 0; i < o.Count; i++)
                    {
                        if (string.IsNullOrWhiteSpace(o[i].Condition))
                        {
                            x.Append(" default=\"").Append(Esc(FlowId(s.Id, i))).Append('"');
                            break;
                        }
                    }
                    x.Append("/>\n");
                    break;
                default:
                    x.Append("    <userTask id=\"").Append(id).Append("\" name=\"").Append(name).Append("\">\n")
                     .Append("      <documentation>Role: ").Append(Esc(s.Role)).Append(s.SlaDays > 0 ? $"; time limit: {s.SlaDays} days" : "")
                     .Append("</documentation>\n    </userTask>\n");
                    break;
            }
        }

        var flowIds = new Dictionary<string, string>();
        foreach (var (source, list) in outs)
        {
            for (var i = 0; i < list.Count; i++)
            {
                var f = list[i];
                var fid = FlowId(source, i);
                flowIds[Key(f)] = fid;
                x.Append("    <sequenceFlow id=\"").Append(Esc(fid)).Append("\" sourceRef=\"").Append(Esc(f.Source))
                 .Append("\" targetRef=\"").Append(Esc(f.Target)).Append('"');
                if (!string.IsNullOrWhiteSpace(f.Label)) x.Append(" name=\"").Append(Esc(f.Label)).Append('"');
                var isRule = steps.TryGetValue(f.Source, out var src) && src.Type == StepType.Decision && !string.IsNullOrWhiteSpace(f.Condition);
                if (!isRule)
                {
                    x.Append("/>\n");
                    continue;
                }
                if (!Conditions.IsSafe(f.Condition)) throw new ArgumentException("Unsafe condition: " + f.Condition);
                x.Append(">\n      <conditionExpression xsi:type=\"tFormalExpression\">").Append(Esc(f.Condition!.Trim()))
                 .Append("</conditionExpression>\n    </sequenceFlow>\n");
            }
        }
        x.Append("  </process>\n");

        // Diagram interchange (positions), so bpmn-js can draw the model as-is.
        x.Append("  <bpmndi:BPMNDiagram id=\"diagram_").Append(Esc(pm.Key)).Append("\">\n")
         .Append("    <bpmndi:BPMNPlane id=\"plane_").Append(Esc(pm.Key)).Append("\" bpmnElement=\"").Append(Esc(processId)).Append("\">\n");
        foreach (var s in steps.Values)
        {
            var b = boxes[s.Id];
            x.Append("      <bpmndi:BPMNShape id=\"").Append(Esc(s.Id)).Append("_di\" bpmnElement=\"").Append(Esc(s.Id)).Append('"');
            if (s.Type == StepType.Decision) x.Append(" isMarkerVisible=\"true\"");
            x.Append(">\n        <dc:Bounds x=\"").Append(b.Left).Append("\" y=\"").Append(b.Top)
             .Append("\" width=\"").Append(b.W).Append("\" height=\"").Append(b.H).Append("\"/>\n")
             .Append("      </bpmndi:BPMNShape>\n");
        }
        var maxBottom = boxes.Count == 0 ? Y0 : boxes.Values.Max(b => b.Bottom);
        int backLane = 0, skipLane = 0;
        foreach (var f in flows)
        {
            var a = boxes[f.Source];
            var b = boxes[f.Target];
            var fid = Esc(flowIds[Key(f)]);
            x.Append("      <bpmndi:BPMNEdge id=\"").Append(fid).Append("_di\" bpmnElement=\"").Append(fid).Append("\">\n");
            var pts = new List<(int X, int Y)>();
            if (b.Cx > a.Cx)
            {
                if (a.Cy == b.Cy && b.Cx - a.Cx > Col)
                {
                    // Skips a column on the same row: route above so it never crosses the steps in between.
                    var y = a.Cy - Row / 2 - 10 * skipLane++;
                    pts.AddRange([(a.Cx, a.Top), (a.Cx, y), (b.Cx, y), (b.Cx, b.Top)]);
                }
                else if (a.Cy == b.Cy)
                {
                    pts.AddRange([(a.Right, a.Cy), (b.Left, b.Cy)]);
                }
                else if (steps[f.Source].Type == StepType.Decision)
                {
                    pts.AddRange([(a.Cx, b.Cy > a.Cy ? a.Bottom : a.Top), (a.Cx, b.Cy), (b.Left, b.Cy)]);
                }
                else
                {
                    var mid = (a.Right + b.Left) / 2;
                    pts.AddRange([(a.Right, a.Cy), (mid, a.Cy), (mid, b.Cy), (b.Left, b.Cy)]);
                }
            }
            else
            {
                // Loop back: route below the diagram.
                var y = maxBottom + 40 + 30 * backLane++;
                pts.AddRange([(a.Cx, a.Bottom), (a.Cx, y), (b.Cx, y), (b.Cx, b.Bottom)]);
            }
            foreach (var p in pts) x.Append("        <di:waypoint x=\"").Append(p.X).Append("\" y=\"").Append(p.Y).Append("\"/>\n");
            x.Append("      </bpmndi:BPMNEdge>\n");
        }
        x.Append("    </bpmndi:BPMNPlane>\n  </bpmndi:BPMNDiagram>\n</definitions>\n");
        return x.ToString();
    }

    /// <summary>Columns by longest path from the start (loops ignored), rows in discovery order.</summary>
    private static Dictionary<string, Box> Layout(Dictionary<string, Step> steps, Dictionary<string, List<Flow>> outs)
    {
        var start = steps.Values.First(s => s.Type == StepType.Start).Id;
        var order = new List<string>();
        var backEdges = new HashSet<string>();
        Dfs(start, outs, [], [], order, backEdges);
        foreach (var id in steps.Keys) if (!order.Contains(id)) order.Add(id);

        // order is reverse post-order = topological order once back edges are removed
        var col = new Dictionary<string, int>();
        foreach (var id in order) col.TryAdd(id, 0);
        foreach (var id in order)
            foreach (var f in outs.GetValueOrDefault(id) ?? [])
                if (!backEdges.Contains(Key(f)) && col.ContainsKey(f.Target))
                    col[f.Target] = Math.Max(col[f.Target], col[id] + 1);

        var rowsUsed = new Dictionary<int, int>();
        var boxes = new Dictionary<string, Box>();
        foreach (var id in Preorder(start, outs, steps.Keys))
        {
            var c = col[id];
            var r = rowsUsed.GetValueOrDefault(c);
            rowsUsed[c] = r + 1;
            int cx = X0 + c * Col, cy = Y0 + r * Row;
            boxes[id] = steps[id].Type switch
            {
                StepType.Start or StepType.End => new Box(cx, cy, 36, 36),
                StepType.Decision => new Box(cx, cy, 50, 50),
                _ => new Box(cx, cy, 120, 80),
            };
        }
        return boxes;
    }

    private static void Dfs(string id, Dictionary<string, List<Flow>> outs, HashSet<string> done, HashSet<string> onStack,
                            List<string> order, HashSet<string> backEdges)
    {
        onStack.Add(id);
        foreach (var f in outs.GetValueOrDefault(id) ?? [])
        {
            if (onStack.Contains(f.Target)) backEdges.Add(Key(f));
            else if (!done.Contains(f.Target)) Dfs(f.Target, outs, done, onStack, order, backEdges);
        }
        onStack.Remove(id);
        done.Add(id);
        order.Insert(0, id);
    }

    /// <summary>Depth-first pre-order, so the first (main) branch takes row 0 in each column.</summary>
    private static List<string> Preorder(string start, Dictionary<string, List<Flow>> outs, IEnumerable<string> all)
    {
        var seen = new List<string>();
        var stack = new List<string> { start };
        while (stack.Count > 0)
        {
            var id = stack[^1];
            stack.RemoveAt(stack.Count - 1);
            if (seen.Contains(id)) continue;
            seen.Add(id);
            var o = outs.GetValueOrDefault(id) ?? [];
            for (var i = o.Count - 1; i >= 0; i--) stack.Add(o[i].Target);
        }
        foreach (var id in all) if (!seen.Contains(id)) seen.Add(id);
        return seen;
    }

    private static string FlowId(string source, int index) => $"flow_{source}_{index + 1}";

    private static string Key(Flow f) => $"{f.Source}->{f.Target}|{f.Condition}";

    internal static string Esc(string? s)
    {
        if (s is null) return "";
        var b = new StringBuilder(s.Length);
        foreach (var c in s)
        {
            b.Append(c switch
            {
                '&' => "&amp;", '<' => "&lt;", '>' => "&gt;", '"' => "&quot;", '\'' => "&apos;", _ => c.ToString(),
            });
        }
        return b.ToString();
    }
}
