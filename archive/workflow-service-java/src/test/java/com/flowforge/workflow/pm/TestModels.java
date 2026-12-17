package com.flowforge.workflow.pm;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

import tools.jackson.databind.json.JsonMapper;

public final class TestModels {

    private TestModels() {
    }

    static ProcessModel tradeLicence() {
        return load("/pm/trade-licence-fire-noc.json");
    }

    /** Same workflow with application form fields (as the AI produces them). */
    public static ProcessModel tradeLicenceWithForms() {
        return load("/pm/trade-licence-forms.json");
    }

    static ProcessModel load(String path) {
        try (InputStream in = TestModels.class.getResourceAsStream(path)) {
            return JsonMapper.builder().build().readValue(in, ProcessModel.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
