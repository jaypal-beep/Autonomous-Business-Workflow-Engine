-- Live applications and their tasks, run by FlowForge's own executor (Engine/Executor.cs).
-- Each application is pinned to the version that was live when it started, so going live with a new
-- version never changes applications already in progress.

create sequence application_ref_seq;

create table application (
    id          uuid         primary key default gen_random_uuid(),
    process_id  bigint       not null references process(id),
    version_id  bigint       not null references process_version(id),
    reference   varchar(40)  not null unique,                  -- e.g. TL-2026-00001
    started_by  varchar(100) not null,
    status      varchar(20)  not null default 'RUNNING',       -- RUNNING | FINISHED | STOPPED
    end_step_id varchar(64),
    problem     text,
    variables   jsonb        not null default '{}',
    started_at  timestamptz  not null default now(),
    ended_at    timestamptz
);
create index application_started_by_idx on application (started_by, started_at desc);

create table app_task (
    id              uuid         primary key default gen_random_uuid(),
    application_id  uuid         not null references application(id),
    step_id         varchar(64)  not null,
    name            varchar(200) not null,
    role            varchar(64),
    assignee        varchar(100),                              -- set for the applicant's own steps
    candidate_group varchar(64),                               -- set for officer steps
    status          varchar(10)  not null default 'OPEN',      -- OPEN | DONE
    created_at      timestamptz  not null default now(),
    due_at          timestamptz,
    completed_by    varchar(100),
    completed_at    timestamptz,
    form_values     jsonb
);
create index app_task_open_group_idx on app_task (status, candidate_group);
create index app_task_open_assignee_idx on app_task (status, assignee);
create index app_task_application_idx on app_task (application_id);

create index audit_event_entity_idx on audit_event (entity, entity_id, at);
