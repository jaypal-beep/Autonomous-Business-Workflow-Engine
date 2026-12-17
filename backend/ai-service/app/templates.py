"""Offline fallback used until an approved LLM gateway is configured, and in tests."""
from .models import ProcessModel

TRADE_LICENCE = ProcessModel.model_validate({
    "key": "trade_licence",
    "name_en": "Trade Licence",
    "name_gu": "વેપાર પરવાનો",
    "steps": [
        {"id": "start", "type": "start", "name_en": "Application received"},
        {"id": "apply", "type": "userTask", "name_en": "Submit application", "role": "APPLICANT",
         "form": [
             {"key": "applicantName", "label_en": "Applicant name", "type": "text", "required": True},
             {"key": "shopArea", "label_en": "Shop area (sq ft)", "type": "number", "required": True},
             {"key": "documents", "label_en": "Documents", "type": "file", "required": True},
         ]},
        {"id": "scrutiny", "type": "userTask", "name_en": "Document scrutiny", "role": "CLERK", "sla_days": 2},
        {"id": "docsOk", "type": "decision", "name_en": "Documents complete?"},
        {"id": "inspect", "type": "userTask", "name_en": "Site inspection", "role": "HEALTH_INSPECTOR", "sla_days": 3},
        {"id": "approve", "type": "userTask", "name_en": "Approve licence", "role": "SECTION_OFFICER", "sla_days": 2},
        {"id": "returned", "type": "end", "name_en": "Returned to applicant"},
        {"id": "issued", "type": "end", "name_en": "Licence issued"},
    ],
    "flows": [
        {"source": "start", "target": "apply"},
        {"source": "apply", "target": "scrutiny"},
        {"source": "scrutiny", "target": "docsOk"},
        {"source": "docsOk", "target": "inspect", "condition": "docsComplete == true", "label": "Yes"},
        {"source": "docsOk", "target": "returned", "condition": "docsComplete == false", "label": "No"},
        {"source": "inspect", "target": "approve"},
        {"source": "approve", "target": "issued"},
    ],
})
