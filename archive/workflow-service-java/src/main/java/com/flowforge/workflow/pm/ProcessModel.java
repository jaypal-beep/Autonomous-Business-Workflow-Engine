package com.flowforge.workflow.pm;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Process Model (PM): the typed description the AI produces (SRS §5.2).
 * BPMN, DMN and forms are generated from it by deterministic code, never by the AI directly.
 */
public record ProcessModel(
        String key,
        @JsonProperty("name_en") String nameEn,
        @JsonProperty("name_gu") String nameGu,
        List<Step> steps,
        List<Flow> flows) {

    public enum StepType {
        @JsonProperty("start") START,
        @JsonProperty("userTask") USER_TASK,
        @JsonProperty("serviceTask") SERVICE_TASK,
        @JsonProperty("decision") DECISION,
        @JsonProperty("end") END
    }

    public record Step(
            String id,
            StepType type,
            @JsonProperty("name_en") String nameEn,
            @JsonProperty("name_gu") String nameGu,
            String role,
            @JsonProperty("sla_days") Integer slaDays,
            List<FormField> form) {

        public List<FormField> formOrEmpty() {
            return form == null ? List.of() : form;
        }
    }

    public record FormField(
            String key,
            @JsonProperty("label_en") String labelEn,
            @JsonProperty("label_gu") String labelGu,
            String type,
            boolean required) {
    }

    public record Flow(String source, String target, String condition, String label) {
    }

    public List<Step> stepsOrEmpty() {
        return steps == null ? List.of() : steps;
    }

    public List<Flow> flowsOrEmpty() {
        return flows == null ? List.of() : flows;
    }
}
