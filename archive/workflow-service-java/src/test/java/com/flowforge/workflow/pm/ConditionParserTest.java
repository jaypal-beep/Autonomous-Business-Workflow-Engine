package com.flowforge.workflow.pm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;

class ConditionParserTest {

    @ParameterizedTest
    @ValueSource(strings = {"shopArea > 500", "docsComplete == true", "fee <= 5000 && zone == 'A'",
            "category != 'food' || shopArea >= 1000.5", "x < -1"})
    void acceptsSimpleComparisons(String c) {
        assertTrue(ConditionParser.isSafe(c), c);
    }

    @ParameterizedTest
    @ValueSource(strings = {"${runtime.exec('rm')}", "shopArea > 500}", "execution.setVariable('a', 1)",
            "a == b", "T(java.lang.Runtime)", "x > 1; y", "", "x == 'a' + 'b'", "obj.method() == 1", "#{x} == 1"})
    void rejectsAnythingElse(String c) {
        assertFalse(ConditionParser.isSafe(c), c);
    }

    @Test
    void wrapsAsExpression() {
        assertEquals("${shopArea > 500}", ConditionParser.toExpression(" shopArea > 500 ").orElseThrow());
    }
}
