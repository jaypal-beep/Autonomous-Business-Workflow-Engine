package com.flowforge.workflow.lifecycle;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.flowable.engine.ProcessEngine;
import org.flowable.engine.ProcessEngineConfiguration;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import com.flowforge.workflow.pm.BpmnGenerator;
import com.flowforge.workflow.pm.ProcessModel;
import com.flowforge.workflow.pm.ProcessModel.Flow;
import com.flowforge.workflow.pm.TestModels;

/** Test runs on a real (in-memory) Flowable engine. */
class SimulatorTest {

    static ProcessEngine engine;
    static Simulator simulator;

    @BeforeAll
    static void start() {
        engine = ProcessEngineConfiguration.createStandaloneInMemProcessEngineConfiguration()
                .setJdbcUrl("jdbc:h2:mem:ffsim;DB_CLOSE_DELAY=1000")
                .setDatabaseSchemaUpdate(ProcessEngineConfiguration.DB_SCHEMA_UPDATE_TRUE)
                .buildProcessEngine();
        simulator = new Simulator(engine.getRepositoryService(), engine.getRuntimeService(), engine.getTaskService(),
                engine.getHistoryService());
    }

    @AfterAll
    static void stop() {
        engine.close();
    }

    @Test
    void everyBranchRunsToAnEnd() {
        ProcessModel pm = TestModels.tradeLicenceWithForms();
        SimulationResult r = simulator.run(pm, new BpmnGenerator().generate(pm), "owner");
        assertEquals("PASSED", r.status(), r.toString());
        assertEquals(9, r.stepsCovered());
        assertTrue(r.notReached().isEmpty());
        List<String> main = r.cases().get(0).path().stream().map(SimulationResult.PathStep::stepId).toList();
        assertEquals(List.of("apply", "scrutiny", "inspect", "fireNoc", "approve"), main);
        List<String> incomplete = r.cases().get(1).path().stream().map(SimulationResult.PathStep::stepId).toList();
        assertEquals(List.of("apply", "scrutiny", "apply", "scrutiny"), incomplete.subList(0, 4), "sent back, then corrected");
        List<String> small = r.cases().get(2).path().stream().map(SimulationResult.PathStep::stepId).toList();
        assertFalse(small.contains("fireNoc"), "500 sq ft skips the fire NOC");
        assertEquals("Licence issued", r.cases().get(2).endedAt());
        assertEquals(0, engine.getRepositoryService().createDeploymentQuery().count(), "test deployment is removed");
    }

    @Test
    void endlessLoopFails() {
        ProcessModel ok = TestModels.tradeLicenceWithForms();
        // "Documents complete?" now always sends the application back: it can never finish.
        List<Flow> flows = new ArrayList<>(ok.flows());
        flows.replaceAll(f -> f.source().equals("docsOk") && f.target().equals("inspect")
                ? new Flow("docsOk", "inspect", "docsComplete == false", "Yes") : f);
        ProcessModel looping = new ProcessModel(ok.key(), ok.nameEn(), ok.nameGu(), ok.steps(), flows);
        SimulationResult r = simulator.run(looping, new BpmnGenerator().generate(looping), "owner");
        assertEquals("FAILED", r.status());
        assertTrue(r.cases().stream().anyMatch(c -> !c.passed() && c.message().contains("did not finish")), r.toString());
    }
}
