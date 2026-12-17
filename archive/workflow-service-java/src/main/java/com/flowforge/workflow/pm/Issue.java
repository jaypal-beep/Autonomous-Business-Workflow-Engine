package com.flowforge.workflow.pm;

/** One finding from the checks, shown in the Checks panel (SRS §8, V-* rules). */
public record Issue(String code, Severity severity, String elementId, String message) {

    public enum Severity { ERROR, WARNING }

    public static Issue error(String code, String elementId, String message) {
        return new Issue(code, Severity.ERROR, elementId, message);
    }

    public static Issue warning(String code, String elementId, String message) {
        return new Issue(code, Severity.WARNING, elementId, message);
    }
}
