package com.flowforge.workflow.pm;

import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Accepts only simple comparisons joined by &amp;&amp; / ||, e.g. {@code shopArea > 500 && docsComplete == true}.
 * Conditions come from the AI and end up as engine expressions, which can call methods. Anything outside
 * this grammar (method calls, brackets, ${}, beans) is rejected, so model output can never run code.
 */
public final class ConditionParser {

    private static final String IDENT = "[A-Za-z][A-Za-z0-9_]{0,63}";
    private static final String LITERAL = "(?:-?\\d{1,12}(?:\\.\\d{1,6})?|true|false|'[A-Za-z0-9 _\\-]{0,64}')";
    private static final String COMPARISON = "\\s*" + IDENT + "\\s*(?:==|!=|>=|<=|>|<)\\s*" + LITERAL + "\\s*";
    private static final Pattern CONDITION = Pattern.compile(COMPARISON + "(?:(?:&&|\\|\\|)" + COMPARISON + ")*");

    private ConditionParser() {
    }

    public static boolean isSafe(String condition) {
        return condition != null && condition.length() <= 300 && CONDITION.matcher(condition).matches();
    }

    /** Engine expression for a safe condition, or empty if it is not safe. */
    public static Optional<String> toExpression(String condition) {
        return isSafe(condition) ? Optional.of("${" + condition.trim() + "}") : Optional.empty();
    }
}
