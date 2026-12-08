"""Cross-user row-level security test for the Supabase library schema.

Runs against a throwaway PostgreSQL container when Docker is available;
otherwise it verifies the schema text statically and skips the live checks.
Set SONORA_RLS_TEST_DSN to point at an existing database instead of Docker.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import time
import unittest
import uuid
from pathlib import Path

SCHEMA = Path(__file__).resolve().parent.parent / "supabase" / "schema.sql"


def _docker_available() -> bool:
    if not shutil.which("docker"):
        return False
    try:
        result = subprocess.run(["docker", "info"], capture_output=True, text=True, timeout=20)
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


class RlsSchemaTextTests(unittest.TestCase):
    def test_policies_scope_every_operation_to_the_owner(self):
        text = SCHEMA.read_text(encoding="utf-8")
        lowered = text.casefold()
        self.assertIn("enable row level security", lowered)
        for verb in ("select", "insert", "update"):
            self.assertIn(f"for {verb}", lowered)
        self.assertIn("(select auth.uid()) = user_id", text)
        self.assertNotIn("service_role", lowered)
        self.assertNotIn("using (true)", lowered)
        # Grants are limited to the owner-scoped authenticated role.
        self.assertIn("grant select, insert, update", lowered)


@unittest.skipUnless(
    os.getenv("SONORA_RLS_TEST_DSN") or _docker_available(),
    "Set SONORA_RLS_TEST_DSN or start Docker to run the live RLS checks",
)
class RlsLiveTests(unittest.TestCase):
    """Live checks: user A must never see, create, or overwrite user B's row."""

    @classmethod
    def setUpClass(cls):
        cls._container = None
        cls._dsn = os.getenv("SONORA_RLS_TEST_DSN")
        if not cls._dsn:
            cls._container = f"sonora-rls-test-{uuid.uuid4().hex[:8]}"
            subprocess.run(
                [
                    "docker", "run", "-d", "--rm",
                    "--name", cls._container,
                    "-e", "POSTGRES_PASSWORD=test",
                    "-e", "POSTGRES_DB=sonora_test",
                    "-p", "127.0.0.1::5432",
                    "postgres:16-alpine",
                ],
                check=True,
                capture_output=True,
                text=True,
                timeout=120,
            )
            for _ in range(45):
                port = subprocess.run(
                    ["docker", "port", cls._container, "5432/tcp"],
                    capture_output=True, text=True, timeout=30,
                ).stdout.strip()
                if port:
                    host_port = port.rsplit(":", 1)[-1]
                    cls._dsn = f"postgresql://postgres:test@127.0.0.1:{host_port}/sonora_test"
                    # The mapped port appears before Postgres accepts
                    # connections; wait until a real query succeeds.
                    try:
                        import psycopg

                        with psycopg.connect(cls._dsn, connect_timeout=3) as conn:
                            with conn.cursor() as cur:
                                cur.execute("select 1")
                    except Exception:
                        time.sleep(2)
                        continue
                    break
                time.sleep(2)
            if not cls._dsn:
                raise unittest.SkipTest("PostgreSQL container did not publish a port")
        cls._install_schema()

    @classmethod
    def tearDownClass(cls):
        if getattr(cls, "_container", None):
            subprocess.run(["docker", "rm", "-f", cls._container], capture_output=True, timeout=60)

    @classmethod
    def _psql(cls, sql: str, user: str | None = None) -> str:
        try:
            import psycopg  # type: ignore
        except ImportError:
            raise unittest.SkipTest("Install psycopg to run the live RLS checks: pip install psycopg[binary]")
        import psycopg

        with psycopg.connect(cls._dsn) as conn:
            with conn.cursor() as cur:
                if user:
                    # Mimic Supabase PostgREST: as the `authenticated` role,
                    # with the caller's id in the JWT claims. Connecting as
                    # the superuser would bypass RLS, so the role switch is
                    # essential for a meaningful check.
                    cur.execute("set local role authenticated")
                    cur.execute(
                        "select set_config('request.jwt.claims', %s, true)",
                        (f'{{"sub": "{user}"}}',),
                    )
                cur.execute(sql)
                try:
                    rows = cur.fetchall()
                except Exception:
                    rows = []
                conn.commit()
                return "\n".join(str(row) for row in rows)

    @classmethod
    def _install_schema(cls):
        # Minimal auth stub so the schema's auth.users/auth.uid() references resolve.
        ddl = """
        do $$ begin
            if not exists (select 1 from pg_roles where rolname = 'authenticated') then
                create role authenticated nologin;
            end if;
        end $$;
        create schema if not exists auth;
        create table if not exists auth.users (id uuid primary key);
        create or replace function auth.uid() returns uuid language plpgsql stable as $$
        declare claims text := current_setting('request.jwt.claims', true);
        begin
            if claims is null or claims = '' then
                return null;
            end if;
            return (claims::jsonb ->> 'sub')::uuid;
        end;
        $$;
        """
        cls._psql(ddl)
        cls._psql(SCHEMA.read_text(encoding="utf-8"))

    def setUp(self):
        self.user_a = str(uuid.uuid4())
        self.user_b = str(uuid.uuid4())
        self._psql(f"insert into auth.users (id) values ('{self.user_a}'), ('{self.user_b}') on conflict do nothing")

    def test_users_cannot_read_each_others_libraries(self):
        self._psql(
            f"insert into public.sonora_libraries (user_id, projects) values ('{self.user_a}', '[{{\"id\":\"a\"}}]'::jsonb)",
            user=self.user_a,
        )
        seen_by_b = self._psql("select user_id::text from public.sonora_libraries", user=self.user_b)
        self.assertNotIn(self.user_a, seen_by_b)

    def test_users_cannot_create_rows_for_others(self):
        with self.assertRaises(Exception):
            self._psql(
                f"insert into public.sonora_libraries (user_id) values ('{self.user_b}')",
                user=self.user_a,
            )

    def test_users_cannot_overwrite_each_others_libraries(self):
        self._psql(
            f"insert into public.sonora_libraries (user_id, projects) values ('{self.user_a}', '[]'::jsonb)",
            user=self.user_a,
        )
        # User B updating user A's row affects zero rows under RLS.
        output = self._psql(
            f"update public.sonora_libraries set projects = '[{{\"id\":\"hijacked\"}}]'::jsonb where user_id = '{self.user_a}'",
            user=self.user_b,
        )
        owner_view = self._psql("select projects::text from public.sonora_libraries", user=self.user_a)
        self.assertNotIn("hijacked", owner_view)


if __name__ == "__main__":
    unittest.main()
