\getenv support_runtime_password SUPPORT_RUNTIME_PASSWORD
\getenv support_migrator_password SUPPORT_MIGRATOR_PASSWORD
\getenv ai_runtime_password AI_RUNTIME_PASSWORD
\getenv ai_migrator_password AI_MIGRATOR_PASSWORD

BEGIN;

SELECT CASE WHEN NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
            THEN format('CREATE ROLE %I', role_name) END,
       format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
              role_name, password),
       format('ALTER ROLE %I IN DATABASE %I SET search_path TO %I',
              role_name, current_database(), schema_name)
FROM (VALUES
        ('support_runtime', 'support', :'support_runtime_password'),
        ('support_migrator', 'support', :'support_migrator_password'),
        ('ai_runtime', 'ai', :'ai_runtime_password'),
        ('ai_migrator', 'ai', :'ai_migrator_password')
     ) AS roles(role_name, schema_name, password)
\gexec

REVOKE CONNECT, TEMPORARY ON DATABASE :"DBNAME" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO support_runtime, support_migrator, ai_runtime, ai_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE SCHEMA IF NOT EXISTS support AUTHORIZATION support_migrator;
CREATE SCHEMA IF NOT EXISTS ai AUTHORIZATION ai_migrator;

REVOKE ALL ON SCHEMA support, ai FROM PUBLIC;
-- TypeORM creates its history tables before the migrations grant runtime access to future tables.
GRANT USAGE ON SCHEMA support TO support_runtime;
GRANT USAGE ON SCHEMA ai TO ai_runtime;

CREATE SCHEMA IF NOT EXISTS extensions;
REVOKE ALL ON SCHEMA extensions FROM PUBLIC;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
ALTER EXTENSION vector SET SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO ai_migrator, ai_runtime;

COMMIT;
