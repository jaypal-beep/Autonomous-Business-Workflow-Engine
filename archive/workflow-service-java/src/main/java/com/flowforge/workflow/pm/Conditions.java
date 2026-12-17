package com.flowforge.workflow.pm;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads the comparisons inside a safe condition (see {@link ConditionParser}) as data. */
public final class Conditions {

    public enum Type { NUMBER, BOOLEAN, TEXT }

    public record Comparison(String variable, String op, Object value, Type type) {

        /** A value for {@link #variable} that makes this comparison true (yes = true) or false. */
        public Object pick(boolean yes) {
            return switch (type) {
                case BOOLEAN -> op.equals("==") == yes ? value : !(Boolean) value;
                case TEXT -> op.equals("==") == yes ? value : "other";
                case NUMBER -> number(yes);
            };
        }

        private Object number(boolean yes) {
            BigDecimal n = (BigDecimal) value;
            BigDecimal v = switch (op) {
                case ">" -> yes ? n.add(BigDecimal.ONE) : n;
                case ">=" -> yes ? n : n.subtract(BigDecimal.ONE);
                case "<" -> yes ? n.subtract(BigDecimal.ONE) : n;
                case "<=" -> yes ? n : n.add(BigDecimal.ONE);
                case "==" -> yes ? n : n.add(BigDecimal.ONE);
                default -> yes ? n.add(BigDecimal.ONE) : n; // "!="
            };
            return v.stripTrailingZeros().scale() <= 0 ? (Object) v.longValueExact() : v.doubleValue();
        }
    }

    private static final Pattern CMP = Pattern.compile(
            "([A-Za-z][A-Za-z0-9_]{0,63})\\s*(==|!=|>=|<=|>|<)\\s*(-?\\d{1,12}(?:\\.\\d{1,6})?|true|false|'[A-Za-z0-9 _\\-]{0,64}')");

    private Conditions() {
    }

    /** Comparisons in order; empty for blank or unsafe conditions. */
    public static List<Comparison> parse(String condition) {
        List<Comparison> out = new ArrayList<>();
        if (!ConditionParser.isSafe(condition)) {
            return out;
        }
        Matcher m = CMP.matcher(condition);
        while (m.find()) {
            String lit = m.group(3);
            if (lit.equals("true") || lit.equals("false")) {
                out.add(new Comparison(m.group(1), m.group(2), Boolean.parseBoolean(lit), Type.BOOLEAN));
            } else if (lit.startsWith("'")) {
                out.add(new Comparison(m.group(1), m.group(2), lit.substring(1, lit.length() - 1), Type.TEXT));
            } else {
                out.add(new Comparison(m.group(1), m.group(2), new BigDecimal(lit), Type.NUMBER));
            }
        }
        return out;
    }
}
