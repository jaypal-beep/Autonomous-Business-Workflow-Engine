package com.flowforge.workflow.lifecycle;

import java.util.List;
import java.util.Map;

/** Outcome of a test run: every case's path through the real engine, and which steps no case reached. */
public record SimulationResult(String status, int stepsTotal, int stepsCovered, List<String> notReached,
                               List<CaseResult> cases, String ranAt, String ranBy) {

    public record CaseResult(String name, Map<String, Object> variables, List<PathStep> path, String endedAt,
                             boolean passed, String message) {
    }

    public record PathStep(String stepId, String name, String role) {
    }
}
