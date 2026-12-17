package com.flowforge.workflow.pm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.flowable.bpmn.converter.BpmnXMLConverter;
import org.flowable.bpmn.model.BpmnModel;
import org.flowable.common.engine.impl.util.io.StringStreamSource;
import org.flowable.engine.ProcessEngine;
import org.flowable.engine.ProcessEngineConfiguration;
import org.flowable.engine.TaskService;
import org.flowable.task.api.Task;
import org.flowable.validation.ProcessValidatorFactory;
import org.flowable.validation.ValidationError;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class BpmnGeneratorTest {

    static ProcessEngine engine;
    final BpmnGenerator generator = new BpmnGenerator();

    @BeforeAll
    static void startEngine() {
        engine = ProcessEngineConfiguration.createStandaloneInMemProcessEngineConfiguration()
                .setJdbcUrl("jdbc:h2:mem:ff;DB_CLOSE_DELAY=1000")
                .setDatabaseSchemaUpdate(ProcessEngineConfiguration.DB_SCHEMA_UPDATE_TRUE)
                .buildProcessEngine();
    }

    @AfterAll
    static void stopEngine() {
        engine.close();
    }

    @Test
    void outputIsDeterministic() {
        ProcessModel pm = TestModels.tradeLicence();
        assertEquals(generator.generate(pm), generator.generate(pm));
    }

    @Test
    void passesFlowableSchemaAndValidation() {
        String xml = generator.generate(TestModels.tradeLicence());
        BpmnModel model = new BpmnXMLConverter().convertToBpmnModel(new StringStreamSource(xml), true, true);
        List<ValidationError> errors = new ProcessValidatorFactory().createDefaultProcessValidator().validate(model)
                .stream().filter(e -> !e.isWarning()).toList();
        assertTrue(errors.isEmpty(), errors.toString());
        assertEquals(9, model.getMainProcess().getFlowElements().stream()
                .filter(e -> !(e instanceof org.flowable.bpmn.model.SequenceFlow)).count());
        assertTrue(model.getLocationMap().size() == 9, "every step has a diagram position");
    }

    @Test
    void connectionsNeverCrossOtherSteps() {
        String xml = generator.generate(TestModels.tradeLicence());
        BpmnModel model = new BpmnXMLConverter().convertToBpmnModel(new StringStreamSource(xml), true, true);
        for (var flow : model.getMainProcess().findFlowElementsOfType(org.flowable.bpmn.model.SequenceFlow.class)) {
            List<org.flowable.bpmn.model.GraphicInfo> pts = model.getFlowLocationGraphicInfo(flow.getId());
            for (var entry : model.getLocationMap().entrySet()) {
                if (entry.getKey().equals(flow.getSourceRef()) || entry.getKey().equals(flow.getTargetRef())) {
                    continue;
                }
                var box = entry.getValue();
                for (int i = 1; i < pts.size(); i++) {
                    assertTrue(!crosses(pts.get(i - 1), pts.get(i), box),
                            flow.getId() + " crosses step " + entry.getKey());
                }
            }
        }
    }

    /** Axis-aligned segment vs rectangle (shrunk by 1px so touching edges don't count). */
    private static boolean crosses(org.flowable.bpmn.model.GraphicInfo p, org.flowable.bpmn.model.GraphicInfo q,
                                   org.flowable.bpmn.model.GraphicInfo box) {
        double x1 = Math.min(p.getX(), q.getX()), x2 = Math.max(p.getX(), q.getX());
        double y1 = Math.min(p.getY(), q.getY()), y2 = Math.max(p.getY(), q.getY());
        double bx1 = box.getX() + 1, bx2 = box.getX() + box.getWidth() - 1;
        double by1 = box.getY() + 1, by2 = box.getY() + box.getHeight() - 1;
        return x1 <= bx2 && x2 >= bx1 && y1 <= by2 && y2 >= by1;
    }

    @Test
    void largeShopIsRoutedThroughFireNoc() {
        assertEquals(List.of("apply", "scrutiny", "inspect", "fireNoc", "approve"), run(800, true));
    }

    @Test
    void smallShopSkipsFireNoc() {
        assertEquals(List.of("apply", "scrutiny", "inspect", "approve"), run(300, true));
    }

    @Test
    void incompleteDocumentsGoBackToApplicant() {
        List<String> path = run(300, false);
        assertEquals(List.of("apply", "scrutiny", "apply"), path.subList(0, 3));
    }

    /** Deploys the generated BPMN, then completes each task as it appears; returns the task path. */
    private List<String> run(int shopArea, boolean docsComplete) {
        String xml = generator.generate(TestModels.tradeLicence());
        engine.getRepositoryService().createDeployment().addString("trade_licence.bpmn20.xml", xml).deploy();
        String pid = engine.getRuntimeService().startProcessInstanceByKey("ff_trade_licence",
                Map.of("shopArea", shopArea, "docsComplete", docsComplete)).getId();
        TaskService tasks = engine.getTaskService();
        List<String> path = new java.util.ArrayList<>();
        for (int i = 0; i < 10; i++) {
            Task t = tasks.createTaskQuery().processInstanceId(pid).singleResult();
            if (t == null) {
                break;
            }
            path.add(t.getTaskDefinitionKey());
            boolean secondPass = path.stream().filter("scrutiny"::equals).count() > 1;
            tasks.complete(t.getId(), Map.of("docsComplete", docsComplete || secondPass));
        }
        return path;
    }
}
