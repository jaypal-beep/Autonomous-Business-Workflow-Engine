# database

PostgreSQL 18 for FlowForge.

* `flowforge` database: application tables (Flyway migrations live in the backend) and Flowable engine tables.
* `keycloak` database: identity provider.
* On first boot `ff-entrypoint.sh` generates random passwords into the internal `ff-secrets` volume
  (`db_password`, `kc_admin_password`). Nothing secret is stored in git.
