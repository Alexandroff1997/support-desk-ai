BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM support.typeorm_migrations WHERE name = 'GrantSupportRuntimePrivileges1796688000000') <> 1
     OR (SELECT count(*) FROM ai.typeorm_migrations WHERE name = 'GrantAiRuntimePrivileges1796688000000') <> 1 THEN
    RAISE EXCEPTION 'Expected both schema migrations exactly once';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'vector')
     OR NOT has_schema_privilege('ai_runtime', 'extensions', 'USAGE')
     OR has_schema_privilege('support_runtime', 'extensions', 'USAGE') THEN
    RAISE EXCEPTION 'Unexpected access to pgvector';
  END IF;
END
$$;

SET LOCAL ROLE support_migrator;
CREATE TABLE support._boundary_probe (id serial PRIMARY KEY, value text NOT NULL);
SET LOCAL ROLE ai_migrator;
CREATE TABLE ai._boundary_probe (id serial PRIMARY KEY, value text NOT NULL);

-- Exercise the default grants as each runtime role, then discard the probe tables.
SELECT format('SET LOCAL ROLE %I', runtime_role),
       format('INSERT INTO %I._boundary_probe (value) VALUES (''before'')', own_schema),
       format('UPDATE %I._boundary_probe SET value = ''after'' WHERE id = 1', own_schema),
       format('DELETE FROM %I._boundary_probe WHERE id = 1 AND value = ''after''', own_schema),
       format($check$
         DO $body$
         BEGIN
           BEGIN
             PERFORM 1 FROM %I._boundary_probe;
             RAISE EXCEPTION 'Runtime role can read the other schema';
           EXCEPTION WHEN insufficient_privilege THEN NULL;
           END;
           BEGIN
             PERFORM 1 FROM %I.typeorm_migrations;
             RAISE EXCEPTION 'Runtime role can read its migration history';
           EXCEPTION WHEN insufficient_privilege THEN NULL;
           END;
           BEGIN
             CREATE TABLE %I._unexpected_ddl (id integer);
             RAISE EXCEPTION 'Runtime role can create tables';
           EXCEPTION WHEN insufficient_privilege THEN NULL;
           END;
         END
         $body$;
       $check$, other_schema, own_schema, own_schema)
FROM (VALUES ('support_runtime', 'support', 'ai'), ('ai_runtime', 'ai', 'support'))
     AS roles(runtime_role, own_schema, other_schema)
\gexec

ROLLBACK;
