-- FlowForge core schema (SRS §5.1). Flowable creates its own ACT_* / FLW_* tables.

create table process (
    id          bigserial primary key,
    tenant_id   varchar(64)  not null default 'default',
    key         varchar(100) not null,
    name        varchar(200) not null,
    owner_id    varchar(100) not null,
    status      varchar(30)  not null default 'DRAFT',
    created_at  timestamptz  not null default now(),
    updated_at  timestamptz  not null default now(),
    unique (tenant_id, key)
);

create table process_version (
    id                bigserial primary key,
    process_id        bigint       not null references process(id),
    number            int          not null,
    pm_json           jsonb        not null,
    bpmn_xml          text,
    dmn_xml           text,
    forms_json        jsonb,
    cause             varchar(20)  not null,           -- GENERATE | CHAT | MANUAL | FIX | UNDO
    parent_version_id bigint references process_version(id),
    author_id         varchar(100) not null,
    content_hash      char(64)     not null,
    status            varchar(30)  not null default 'DRAFT',
    frozen            boolean      not null default false,
    created_at        timestamptz  not null default now(),
    unique (process_id, number)
);

create table conversation_turn (
    id          bigserial primary key,
    process_id  bigint      not null references process(id),
    version_id  bigint references process_version(id),
    role        varchar(10) not null,                   -- USER | ASSISTANT
    text        text        not null,
    language    varchar(5)  not null default 'en',
    latency_ms  int,
    created_at  timestamptz not null default now()
);

create table validation_report (
    id          bigserial primary key,
    version_id  bigint      not null references process_version(id),
    status      varchar(10) not null,                   -- PASSED | FAILED
    issues      jsonb       not null default '[]',
    created_at  timestamptz not null default now()
);

create table simulation_run (
    id          bigserial primary key,
    version_id  bigint      not null references process_version(id),
    status      varchar(10) not null,
    summary     jsonb       not null default '{}',
    cases       jsonb       not null default '[]',
    created_at  timestamptz not null default now()
);

create table approval_request (
    id              bigserial primary key,
    version_id      bigint       not null references process_version(id),
    maker_id        varchar(100) not null,
    checker_id      varchar(100),
    status          varchar(20)  not null default 'PENDING',
    maker_comment   text,
    checker_comment text,
    submitted_at    timestamptz  not null default now(),
    decided_at      timestamptz,
    constraint maker_is_not_checker check (checker_id is null or checker_id <> maker_id)  -- FR-007.2
);

create table deployment (
    id                    bigserial primary key,
    version_id            bigint       not null references process_version(id),
    engine_deployment_id  varchar(64)  not null,
    engine_definition_key varchar(255) not null,
    engine_version        int          not null,
    deployed_by           varchar(100) not null,
    deployed_at           timestamptz  not null default now(),
    status                varchar(20)  not null default 'LIVE'
);

create table role_catalogue (
    id         bigserial primary key,
    tenant_id  varchar(64)  not null default 'default',
    code       varchar(64)  not null,
    name_en    varchar(120) not null,
    name_gu    varchar(120),
    active     boolean      not null default true,
    unique (tenant_id, code)
);

create table policy_rule (
    id          bigserial primary key,
    tenant_id   varchar(64)  not null default 'default',
    code        varchar(32)  not null,
    description text         not null,
    expression  jsonb        not null,
    severity    varchar(10)  not null,                  -- ERROR | WARNING
    active      boolean      not null default true,
    unique (tenant_id, code)
);

create table audit_event (
    id          bigserial primary key,
    tenant_id   varchar(64)  not null default 'default',
    actor_id    varchar(100) not null,
    action      varchar(40)  not null,
    entity      varchar(40)  not null,
    entity_id   varchar(64),
    version_id  bigint,
    details     jsonb        not null default '{}',
    ip          varchar(64),
    at          timestamptz  not null default now()
);

-- Seed: demo tenant role catalogue (SRS Appendix A.3)
insert into role_catalogue (code, name_en, name_gu) values
    ('APPLICANT',           'Applicant',            'અરજદાર'),
    ('CLERK',               'Clerk',                'કારકુન'),
    ('HEALTH_INSPECTOR',    'Health Inspector',     'આરોગ્ય નિરીક્ષક'),
    ('SECTION_OFFICER',     'Section Officer',      'વિભાગ અધિકારી'),
    ('DEPUTY_COMMISSIONER', 'Deputy Commissioner',  'નાયબ કમિશનર'),
    ('FIRE_OFFICER',        'Fire Officer',         'ફાયર ઓફિસર');
