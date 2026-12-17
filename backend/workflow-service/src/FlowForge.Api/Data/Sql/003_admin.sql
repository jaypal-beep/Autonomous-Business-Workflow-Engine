-- Master admin: departments, the user directory and tenant settings (policies, AI settings).

create table department (
    id          bigserial primary key,
    tenant_id   varchar(64)  not null default 'default',
    name        varchar(120) not null,
    name_gu     varchar(120),
    head_user   varchar(100),                              -- app_user.username
    created_at  timestamptz  not null default now(),
    unique (tenant_id, name)
);

-- With Keycloak, a row is added or refreshed when the person signs in (GET /api/me).
-- With local sign-in (Development only), this table is the list of people who can sign in.
create table app_user (
    id             bigserial primary key,
    tenant_id      varchar(64)  not null default 'default',
    username       varchar(100) not null,
    name           varchar(200) not null,
    email          varchar(200),
    department_id  bigint references department(id),
    roles          text[]       not null default '{}',      -- realm roles: PROCESS_OWNER, APPROVER, ...
    groups         text[]       not null default '{}',      -- business groups: CLERK, FIRE_OFFICER, ...
    active         boolean      not null default true,
    last_active_at timestamptz,
    created_at     timestamptz  not null default now(),
    unique (tenant_id, username)
);
create unique index app_user_email_idx on app_user (tenant_id, lower(email)) where email is not null;

-- One row per setting; missing rows mean "use the default in code" (Services/Settings.cs).
create table app_setting (
    tenant_id   varchar(64)  not null default 'default',
    key         varchar(64)  not null,
    value       jsonb        not null,
    updated_by  varchar(100) not null,
    updated_at  timestamptz  not null default now(),
    primary key (tenant_id, key)
);

create index audit_event_at_idx on audit_event (tenant_id, at desc);
