# Verification scope

The root `npm test` command runs the earlier feasibility prototype. The current Next.js/Fastify/PostgreSQL studio has separate commands and a [studio CI workflow](../.github/workflows/studio-ci.yml).

## Routine checks

Install locked dependencies with `npm ci`. API/web compilation does not require live provider credentials:

```sh
npm run check:f3
npm run check:web
npm run build:api
npm run build:web
```

These focused checks use mocked HTTP providers and do not need a database:

```sh
node --import tsx --test tests/f3/config.test.ts tests/f3/brevo.test.ts tests/storage/supabase.test.ts tests/deployment/host-runtime.test.ts tests/deployment/hosted-database.test.mjs tests/deployment/vercel.test.mjs
```

## Database integration checks

```sh
npm run test:f2
npm run test:f3
npm run test:f5
npm run test:f13
```

The existing harness creates disposable local PostgreSQL clusters, random database credentials and fabricated users. It exercises actual migrations, database roles and application routes. F13 injects a simulated Instagram provider; a pass does not establish a live Meta connection or publishing permission.

The workflow uses Windows and Node 24 to match the existing embedded database path. On Linux, the installed `@embedded-postgres/linux-x64` binary may fail before any assertion because a native library such as `libicuuc.so.60` is unavailable. That is a test-environment failure, not a passing integration test. Do not point the test harness at production to work around it. A portable database harness is future work.

Some restricted environments also prevent the `tsx` CLI from creating its local IPC pipe. The equivalent `node --import tsx --test ...` entry point avoids the CLI launcher, but still needs the database binary and its normal platform permissions for integration suites.

## Rendering and browser checks

`test:f9`, `test:f11` and related browser scripts cover additional narration, rendering and output-history behavior. Rendering requires the real FFmpeg binary and a compatible Devanagari font. The current browser harnesses have platform-specific browser paths. These are separate from the new routine CI job; see the milestone documents for their recorded evidence and limits.

`npm ci --ignore-scripts`, as used by the new job, deliberately does not download the FFmpeg executable. This is sufficient for the selected non-rendering suites, not for a full video-render test.

## Live acceptance

Live speech, storage smoke tests and Meta publishing can consume allowance, write remote data or publish content. They are opt-in and excluded from routine CI. Complete them only with a configured development account and explicit approval for that concrete external action.

Record the commit, environment, tested path, result and remaining limitations. Keep provider secrets, OAuth codes, cookies, private project content and raw token-bearing errors out of logs. Use the [completion roadmap](COMPLETION-ROADMAP.md) for the hosted video and social publishing acceptance gates.
