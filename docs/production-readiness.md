# Production readiness

This checklist records repository-level controls and distinguishes them from
choices that belong to a deployment. N/A means the repository does not select
or provide that external service; operators still need to decide how to meet
those needs before production.

| Checklist item | Status |
| --- | --- |
| Update dependencies to current stable releases | **Done.** Direct dependencies are current; compatible transitive updates are locked in `package-lock.json`. |
| Resolve known vulnerabilities | **Done for the npm lockfile.** `npm audit` reports no known vulnerabilities, and CI fails on high or critical npm advisories. |
| Pin/lock dependencies and enable Dependabot | **Done.** CI uses `npm ci`; Dependabot checks npm workspaces and GitHub Actions weekly. |
| CI build, lint, and tests on every PR | **Done.** CI runs typecheck, Biome checks for unused imports and debugger statements, i18n checks, unit tests, PostgreSQL tests, production build, and Playwright. |
| Core test coverage; no failing or skipped tests | **N/A for the live-S3 tests.** The two real-service cases require a configured `TITO_TEST_S3_ENDPOINT`; deterministic S3 behavior tests use a fake service and run without it. |
| Secrets management; no secrets in code or history | **Done for configuration; history review N/A.** Secrets are environment-configured and `.env` is ignored. The changed dependency/config files were scanned; a full historical scan requires repository-level secret-scanning access. |
| Authentication/authorization, validation, dependency and code scanning | **Done for repository controls.** Authentication, authorization and validation have application tests; npm audit runs in CI and GitHub code-scanning automation runs for pull requests. |
| Structured logs, metrics, health checks, error tracking | **Partly N/A.** Structured Fastify logs and `/api/health` are provided. Metrics and error tracking are deployment integrations; no monitoring vendor or backend is selected here. |
| Configuration and dev/stage/prod separation | **Done for configuration guidance.** `.env.example` lists settings and deployment docs require separate databases and credentials. A staging profile is deployment-specific and is not built into the app. |
| Setup, architecture, deployment, contribution, license, security docs | **Done.** See the README, `CONTRIBUTING.md`, `SECURITY.md`, and `LICENSE`. |
| Versioning, changelog, reproducible builds | **Done for the release process.** Versions use semantic versioning, changes go in `CHANGELOG.md`, and `npm ci` reproduces locked installs. A provider-specific release workflow is N/A because no release platform is selected. |
| Timeouts, retries, graceful shutdown, load sanity check | **Partly N/A.** The server handles SIGINT/SIGTERM gracefully and integration clients use bounded requests/retries. A load profile is deployment-specific; no production topology or workload baseline is defined here. |

This document does not certify that a particular deployment is production-ready.
Operators must configure secrets, TLS, backups, monitoring, and network policy
for their selected hosting environment.
