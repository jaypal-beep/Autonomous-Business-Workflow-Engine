package com.flowforge.workflow.runtime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

import com.flowforge.workflow.pm.ProcessModel.FormField;

class FormValuesTest {

    static FormField field(String type) {
        return new FormField("f", "Field", null, type, true);
    }

    @Test
    void valuesBecomeTypedVariables() {
        assertEquals(800L, ApplicationService.coerce(field("number"), "800"));
        assertEquals(12.5, ApplicationService.coerce(field("number"), "12.5"));
        assertEquals(true, ApplicationService.coerce(field("boolean"), "yes"));
        assertEquals(false, ApplicationService.coerce(field("boolean"), false));
        assertEquals("2026-12-19", ApplicationService.coerce(field("date"), "2026-12-19"));
        assertNull(ApplicationService.coerce(field("text"), "  "));
    }

    @Test
    void wrongValuesAreRejectedWithTheFieldName() {
        var e = assertThrows(IllegalArgumentException.class, () -> ApplicationService.coerce(field("number"), "eight hundred"));
        assertEquals("\"Field\" is not a valid number.", e.getMessage());
        assertThrows(IllegalArgumentException.class, () -> ApplicationService.coerce(field("boolean"), "maybe"));
        assertThrows(IllegalArgumentException.class, () -> ApplicationService.coerce(field("date"), "19/12/2026"));
    }
}
