# Contributing

## Development setup

Use Node.js 24 or newer and install the exact locked dependency versions:

```bash
npm ci
npm run dev
```

Before opening a pull request, run the checks relevant to your changes:

```bash
npm run lint
npm run typecheck
npm run i18n:check
npm test
npm run build
```

End-to-end tests use Playwright and need Chromium installed with
`npx playwright install --with-deps chromium`. Server tests use in-memory SQLite
by default. To run them against PostgreSQL, set `TITO_TEST_DATABASE_URL` to a
test-only database; tests create and drop their own schemas.

## Changes and releases

Keep changes focused and add or update tests for behavior changes. Do not commit
`.env` files, credentials, or real customer data. Update `CHANGELOG.md` under
`Unreleased` for user-visible changes.

Before a release, update the package versions together, move the relevant
changelog entries into a versioned section, and confirm the pull-request CI
checks pass. Tag the release with the same version and publish release notes
from that changelog section.
