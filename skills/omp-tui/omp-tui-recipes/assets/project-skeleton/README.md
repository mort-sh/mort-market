# my-omp-extension

Skeleton for an [omp](https://omp.sh) extension with a status widget (detail levels, position), a `/my-ui`
settings command with completions, persisted settings, pure render functions and tests.

```
src/extension.ts   entry (package.json omp.extensions): events -> state -> widget; /my-ui command
src/render.ts      pure layout: Paint (Theme or plain), renderMinimal / renderBlock / renderWidget
src/settings.ts    detail + position, JSON in omp's agent dir, per-field fallback
scripts/install.ts adds this checkout to ~/.omp/agent/config.yml (idempotent, keeps comments)
test/              bun:test: settings round-trip, render width-safety with a real Theme, completions
```

## Make it yours

1. Copy this folder, then rename `my-omp-extension` (package name, `settings.ts` file name, `install.ts` message), `my-ui`, `My Extension`, `my-ext`.
2. `bun install`, then `bun run verify` (tsc + biome + tests) should be green before you change anything.
3. Replace the `Stats` model and the event handlers in `src/extension.ts`; change the rows in `src/render.ts`.
4. `bun run install-extension` (edits `~/.omp/agent/config.yml`; `--dry-run` previews), restart omp, run `/my-ui`.
   One-off try without installing: `omp -e ./src/extension.ts`.
5. Add packages with `bun add`, never by editing `package.json`.
