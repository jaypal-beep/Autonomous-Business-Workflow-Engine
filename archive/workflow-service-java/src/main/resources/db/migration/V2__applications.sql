-- Reference numbers for applications started on live workflows (e.g. TL-2026-00001).
create sequence application_ref_seq;

create index audit_event_entity_idx on audit_event (entity, entity_id, at);
create index deployment_version_idx on deployment (version_id, status);
