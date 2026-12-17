"""Process Model (PM): the typed JSON the AI produces. BPMN, DMN and forms are generated from it
deterministically by the workflow service (SRS §5.2)."""
from typing import Literal

from pydantic import BaseModel, Field

StepType = Literal["start", "userTask", "serviceTask", "decision", "end"]


class Field_(BaseModel):
    key: str
    label_en: str
    label_gu: str | None = None
    type: Literal["text", "number", "date", "file", "select", "boolean"] = "text"
    required: bool = False


class Step(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]*$")
    type: StepType
    name_en: str
    name_gu: str | None = None
    role: str | None = None
    sla_days: int | None = Field(default=None, ge=0)
    form: list[Field_] = []


class Flow(BaseModel):
    source: str
    target: str
    condition: str | None = None
    label: str | None = None


class ProcessModel(BaseModel):
    key: str
    name_en: str
    name_gu: str | None = None
    steps: list[Step]
    flows: list[Flow]


class GenerateRequest(BaseModel):
    description: str = Field(min_length=3, max_length=8000)
    language: Literal["en", "gu"] = "en"
    current_model: ProcessModel | None = None   # set for chat refinement ("add fire NOC ...")
    roles: list[str] | None = None              # department role catalogue
    llm_model: Literal["gpt-4.1", "gpt-4.1-mini"] | None = None   # the admin's choice (FlowForge AI settings)
    temperature: float | None = Field(default=None, ge=0, le=1)  # the admin's "Creativity"


class GenerateResponse(BaseModel):
    model: ProcessModel
    source: Literal["llm", "template"]
    notes: list[str] = []
    tokens: int | None = None   # total tokens the provider reported, when it was an AI call
