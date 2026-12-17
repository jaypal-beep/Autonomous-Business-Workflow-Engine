-- Demo policy pack (SRS §8.2), checked on every new version by Services/Checks.cs. expression names the C# check.
insert into policy_rule (code, description, expression, severity) values
    ('P-LIC-01', 'Licence processes must contain a document-verification step before any approval.', '{"check": "P-LIC-01"}', 'ERROR'),
    ('P-LIC-02', 'Licence processes must contain an inspection step.',                                '{"check": "P-LIC-02"}', 'ERROR'),
    ('P-LIC-03', 'Applications with fee > ₹5,000 require approval at Deputy Commissioner level or above.', '{"check": "P-LIC-03"}', 'ERROR'),
    ('P-LIC-04', 'Rejection paths must notify the applicant with a reason.',                          '{"check": "P-LIC-04"}', 'WARNING'),
    ('P-LIC-05', 'Overall SLA must not exceed the statutory maximum configured for the service.',     '{"check": "P-LIC-05"}', 'WARNING')
on conflict (tenant_id, code) do nothing;

-- AI calls made for drafting and chat, for the "last 30 days" panel in AI settings. No prompt text is kept.
create table ai_call (
    id          bigserial primary key,
    tenant_id   varchar(64)  not null default 'default',
    kind        varchar(10)  not null,                     -- GENERATE | REFINE
    model       varchar(40),
    ok          boolean      not null,
    latency_ms  int          not null,
    tokens      int,
    at          timestamptz  not null default now()
);
create index ai_call_at_idx on ai_call (tenant_id, at desc);

create index app_task_completed_by_idx on app_task (completed_by);
