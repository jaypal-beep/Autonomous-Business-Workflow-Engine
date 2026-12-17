package com.flowforge.workflow;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.flowable.engine.RepositoryService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.flowforge.workflow.generate.AiClient;
import com.flowforge.workflow.pm.ProcessModel;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The whole product loop on real PostgreSQL 18 + Flowable, with only the AI mocked:
 * generate → refine → undo → test → approval rules → go live → an application through every officer.
 * Run explicitly: mvn test -Dtest=LifecycleIT (needs no Docker; not part of the image build).
 */
@SpringBootTest
@AutoConfigureMockMvc
class LifecycleIT {

    static EmbeddedPostgres pg;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry r) throws IOException {
        pg = EmbeddedPostgres.builder().start();
        r.add("spring.datasource.url", () -> pg.getJdbcUrl("postgres", "postgres"));
        r.add("spring.datasource.username", () -> "postgres");
        r.add("spring.datasource.password", () -> "");
    }

    @AfterAll
    static void stop() throws IOException {
        pg.close();
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired RepositoryService repository;
    @MockitoBean AiClient ai;

    static RequestPostProcessor user(String name, String roles, String groups) {
        List<org.springframework.security.core.GrantedAuthority> auth = new ArrayList<>();
        for (String r : roles.split(",")) {
            if (!r.isBlank()) auth.add(new SimpleGrantedAuthority("ROLE_" + r));
        }
        for (String g : groups.split(",")) {
            if (!g.isBlank()) auth.add(new SimpleGrantedAuthority("GROUP_" + g));
        }
        return jwt().jwt(j -> j.claim("preferred_username", name)).authorities(auth);
    }

    static final RequestPostProcessor OWNER = user("owner", "PROCESS_OWNER,APPROVER", "SECTION_OFFICER");
    static final RequestPostProcessor APPROVER = user("approver", "APPROVER", "DEPUTY_COMMISSIONER");
    static final RequestPostProcessor ASHA = user("asha", "PARTICIPANT", "APPLICANT");
    static final RequestPostProcessor RAVI = user("ravi", "PARTICIPANT", "APPLICANT");
    static final RequestPostProcessor CLERK = user("clerk", "PARTICIPANT", "CLERK");
    static final RequestPostProcessor INSPECTOR = user("inspector", "PARTICIPANT", "HEALTH_INSPECTOR");
    static final RequestPostProcessor FIRE = user("fire", "PARTICIPANT", "FIRE_OFFICER");
    static final RequestPostProcessor OFFICER = user("officer", "PARTICIPANT", "SECTION_OFFICER");

    ProcessModel model() throws IOException {
        try (InputStream in = getClass().getResourceAsStream("/pm/trade-licence-forms.json")) {
            return json.readValue(in, ProcessModel.class);
        }
    }

    ResultActions call(MockHttpServletRequestBuilder req, RequestPostProcessor who, Object body) throws Exception {
        req = req.with(who);
        if (body != null) {
            req = req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mvc.perform(req);
    }

    JsonNode read(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    @Test
    void fullLifecycle() throws Exception {
        ProcessModel pm = model();
        when(ai.generate(anyString(), anyString(), anyList())).thenReturn(new AiClient.GenerateResult(pm, "llm", List.of("mock")));

        // 1. Generate → checked version 1
        call(post("/api/v1/processes/generate"), OWNER, Map.of("description", "Trade licence with fire NOC for big shops", "language", "en"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.status").value("CHECKED"));
        call(post("/api/v1/processes/generate"), CLERK, Map.of("description", "Trade licence with fire NOC")).andExpect(status().isForbidden());

        // 2. Refine by chat → version 2 with a readable change list
        List<ProcessModel.Step> steps = new ArrayList<>(pm.steps());
        ProcessModel.Step fire = steps.get(6);
        steps.set(6, new ProcessModel.Step(fire.id(), fire.type(), fire.nameEn(), fire.nameGu(), fire.role(), 3, fire.form()));
        ProcessModel refined = new ProcessModel("something_else", pm.nameEn(), pm.nameGu(), steps, pm.flows());
        when(ai.refine(anyString(), anyString(), anyList(), any())).thenReturn(new AiClient.GenerateResult(refined, "llm", List.of()));
        call(post("/api/v1/processes/trade_licence/refine"), OWNER, Map.of("message", "Fire NOC within 3 days"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.processKey").value("trade_licence"))
                .andExpect(jsonPath("$.changes[0].text").value(containsString("5 days → 3 days")));
        call(get("/api/v1/processes/trade_licence/conversation"), OWNER, null)
                .andExpect(jsonPath("$", hasSize(3))).andExpect(jsonPath("$[2].role").value("ASSISTANT"));

        // 3. Undo → version 3 is a copy of version 1
        call(post("/api/v1/processes/trade_licence/versions/1/restore"), OWNER, null)
                .andExpect(jsonPath("$.version").value(3)).andExpect(jsonPath("$.changes[0].text").value(containsString("3 days → 5 days")));
        call(get("/api/v1/processes/trade_licence/versions"), OWNER, null).andExpect(jsonPath("$[*].cause", contains("UNDO", "CHAT", "GENERATE")));

        // 4. Can't send for approval before a passing test; the test runs every branch on the engine
        call(post("/api/v1/processes/trade_licence/submit"), OWNER, Map.of()).andExpect(status().isConflict());
        JsonNode run = read(call(post("/api/v1/processes/trade_licence/test"), OWNER, null).andExpect(status().isOk()));
        assertEquals("PASSED", run.get("status").asText(), run.toString());
        assertEquals(3, run.get("cases").size(), run.toString());          // main path, docs incomplete, small shop
        assertEquals(9, run.get("stepsCovered").asInt(), run.toString());
        assertEquals(0, repository.createDeploymentQuery().deploymentTenantId("ff-sim").count(), "test deployment removed");

        // 5. Submit → frozen; maker can't approve own work; return needs a reason
        call(post("/api/v1/processes/trade_licence/submit"), OWNER, Map.of("comment", "Fire NOC added")).andExpect(status().isOk());
        call(post("/api/v1/processes/trade_licence/refine"), OWNER, Map.of("message", "one more change")).andExpect(status().isConflict());
        JsonNode pending = read(call(get("/api/v1/approvals"), APPROVER, null).andExpect(jsonPath("$", hasSize(1))));
        long approvalId = pending.get(0).get("id").asLong();
        assertEquals("PASSED", pending.get(0).get("testStatus").asText());
        call(post("/api/v1/approvals/" + approvalId + "/decision"), OWNER, Map.of("decision", "APPROVE")).andExpect(status().isForbidden());
        call(post("/api/v1/approvals/" + approvalId + "/decision"), APPROVER, Map.of("decision", "RETURN")).andExpect(status().isBadRequest());
        call(post("/api/v1/processes/trade_licence/go-live"), OWNER, null).andExpect(status().isConflict());
        call(post("/api/v1/approvals/" + approvalId + "/decision"), APPROVER, Map.of("decision", "APPROVE", "comment", "OK"))
                .andExpect(status().isOk());

        // 6. Go live
        call(post("/api/v1/processes/trade_licence/go-live"), OWNER, null).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(3));
        call(get("/api/v1/processes/trade_licence/latest"), APPROVER, null)
                .andExpect(jsonPath("$.status").value("LIVE")).andExpect(jsonPath("$.liveVersion").value(3))
                .andExpect(jsonPath("$.approval.checker").value("approver")).andExpect(jsonPath("$.testRun.status").value("PASSED"));

        // 7. Applicant starts; their task is theirs alone
        call(get("/api/v1/services"), ASHA, null).andExpect(jsonPath("$[0].key").value("trade_licence"));
        JsonNode started = read(call(post("/api/v1/services/trade_licence/start"), ASHA, null).andExpect(status().isOk()));
        assertEquals(true, started.get("reference").asText().matches("TL-\\d{4}-00001"), started.toString());
        String applyTask = read(call(get("/api/v1/tasks"), ASHA, null).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].stepId").value("apply"))).get(0).get("id").asText();
        call(get("/api/v1/tasks"), RAVI, null).andExpect(jsonPath("$", empty()));
        call(get("/api/v1/tasks/" + applyTask), RAVI, null).andExpect(status().isForbidden());
        call(post("/api/v1/tasks/" + applyTask + "/complete"), ASHA, Map.of("values", Map.of("applicantName", "Asha Patel")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Shop area")));
        call(post("/api/v1/tasks/" + applyTask + "/complete"), ASHA,
                Map.of("values", Map.of("applicantName", "Asha Patel", "shopArea", "800", "documents", "plan.pdf"))).andExpect(status().isOk());

        // 8. Clerk sees the application data and a yes/no for the decision that follows
        String scrutiny = read(call(get("/api/v1/tasks"), CLERK, null).andExpect(jsonPath("$[0].stepId").value("scrutiny"))).get(0).get("id").asText();
        call(get("/api/v1/tasks/" + scrutiny), CLERK, null)
                .andExpect(jsonPath("$.fields[0].key").value("docsComplete")).andExpect(jsonPath("$.fields[0].type").value("boolean"))
                .andExpect(jsonPath("$.application[*].key", hasItem("shopArea")));
        call(get("/api/v1/tasks/" + scrutiny), FIRE, null).andExpect(status().isForbidden());
        complete(CLERK, "scrutiny", Map.of("docsComplete", true));
        complete(INSPECTOR, "inspect", Map.of());
        complete(FIRE, "fireNoc", Map.of());              // 800 sq ft → fire NOC needed
        complete(OFFICER, "approve", Map.of());

        // 9. Asha sees the outcome
        call(get("/api/v1/applications/mine"), ASHA, null)
                .andExpect(jsonPath("$[0].finished").value(true)).andExpect(jsonPath("$[0].where").value("Licence issued"))
                .andExpect(jsonPath("$[0].endedAt", not(nullValue())));
        call(get("/api/v1/processes"), OWNER, null).andExpect(jsonPath("$[0].live_version").value(3));
    }

    private void complete(RequestPostProcessor who, String step, Map<String, Object> values) throws Exception {
        JsonNode inbox = read(call(get("/api/v1/tasks"), who, null).andExpect(status().isOk()));
        assertEquals(step, inbox.get(0).get("stepId").asText(), inbox.toString());
        call(post("/api/v1/tasks/" + inbox.get(0).get("id").asText() + "/complete"), who, Map.of("values", values))
                .andExpect(status().isOk());
    }
}
