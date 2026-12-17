package com.flowforge.workflow.pm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.flowforge.workflow.pm.ProcessModel.FormField;
import com.flowforge.workflow.pm.ProcessModel.Step;

/** Test-case derivation, decision fields on task forms, and the change list. */
class LifecycleRulesTest {

    @Test
    void comparisonsGiveValuesOnBothSidesOfTheBoundary() {
        var c = Conditions.parse("shopArea > 500 && docsComplete == true");
        assertEquals(2, c.size());
        assertEquals(501L, c.get(0).pick(true));
        assertEquals(500L, c.get(0).pick(false));
        assertEquals(true, c.get(1).pick(true));
        assertEquals(false, c.get(1).pick(false));
        assertEquals(10L, Conditions.parse("days >= 10").get(0).pick(true));
        assertEquals(9L, Conditions.parse("days >= 10").get(0).pick(false));
        assertEquals("other", Conditions.parse("zone == 'A'").get(0).pick(false));
        assertTrue(Conditions.parse("x > 1; drop table").isEmpty(), "unsafe conditions are ignored");
    }

    @Test
    void casesCoverMainPathAndEachRule() {
        List<TestCases.TestCase> cases = TestCases.derive(TestModels.tradeLicenceWithForms());
        assertEquals(3, cases.size());
        assertEquals(Map.of("docsComplete", true, "shopArea", 501L), cases.get(0).variables());
        assertEquals(false, cases.get(1).variables().get("docsComplete"));
        assertEquals(500L, cases.get(2).variables().get("shopArea"));
        assertEquals("Shop area = 500", cases.get(2).name());
    }

    @Test
    void clerkFormGetsTheDecisionItFeeds() {
        ProcessModel pm = TestModels.tradeLicenceWithForms();
        List<FormField> clerk = FormResolver.fieldsFor(pm, "scrutiny");
        assertEquals(1, clerk.size());
        assertEquals("docsComplete", clerk.get(0).key());
        assertEquals("boolean", clerk.get(0).type());
        assertEquals("Documents complete?", clerk.get(0).labelEn());
        // shopArea is collected by the applicant's form, so the inspector is not asked again
        assertTrue(FormResolver.fieldsFor(pm, "inspect").isEmpty());
        assertEquals(3, FormResolver.fieldsFor(pm, "apply").size());
    }

    @Test
    void changesAreListedInPlainLanguage() {
        ProcessModel a = TestModels.tradeLicenceWithForms();
        List<Step> steps = new ArrayList<>(a.steps());
        Step fire = steps.get(6);
        steps.set(6, new Step(fire.id(), fire.type(), fire.nameEn(), null, fire.role(), 3, null));
        steps.add(7, new Step("payFee", ProcessModel.StepType.USER_TASK, "Pay fee", null, "APPLICANT", 7, null));
        steps.removeIf(s -> s.id().equals("inspect"));
        ProcessModel b = new ProcessModel(a.key(), a.nameEn(), a.nameGu(), steps, a.flows());
        List<String> texts = ModelDiff.compare(a, b).stream().map(ModelDiff.Change::text).toList();
        assertTrue(texts.contains("\"Fire NOC\" time limit: 5 days → 3 days"), texts.toString());
        assertTrue(texts.contains("Added \"Pay fee\" (Applicant)"), texts.toString());
        assertTrue(texts.contains("Removed \"Site inspection\""), texts.toString());
        assertTrue(ModelDiff.compare(a, a).isEmpty());
    }
}
