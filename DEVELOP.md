# Developing skolia

| Folder | What | Language |
|---|---|---|
| `analysis/` | analyser, `skolia-ingest`'s container (job worker) | Python, uv |
| `lexicon/` | the lexicon build: Kaikki's extract to each language's SQLite file in the lexicon Worker's D1 schema | Python, uv |
| `lexicon-api/` | `skolia-lexicon`: the lexicon Worker, its API at /v1 and the lexicon app at its root | TypeScript, Hono on Workers |
| `lexicon-app/` | the lexicon app: the dictionary on its own, which the lexicon Worker serves | Svelte 5, TypeScript, Vite |
| `lexicon-ui/` | the dictionary's pages and lookups, which the reader and the lexicon app share | Svelte 5, TypeScript |
| `ui/controls/` | controls the reader and the dictionary share: buttons, the search field, the language picker | Svelte 5, TypeScript |
| `ui/theme/` | the design tokens: colours, fonts and sizes, as CSS variables | CSS |
| `api/` | `skolia-api`: documents, import, serving analyses and bundles | TypeScript, Hono on Workers |
| `ingest/` | `skolia-ingest`'s Worker: runs ingest for each document (a Workflow) and the analysis containers | TypeScript, Workers |
| `reader/` | the reader app (phone and desktop) | Svelte 5, TypeScript, Vite |
| `lib/ts/` | types and blob keys used by api and reader; `schema.gen.ts` is generated from the Python schemas | TypeScript |
| `lib/py/` | what the analysis and the lexicon build share: UD labels, lemma ids, Polish morphology (Morfeusz, NKJP tags) and Walenty | Python, uv |
| `data/` | git-ignored: Kaikki extract, lexicon, local SQLite, sample texts | |

## Running it all locally

```
reader (Vite, :5173) → wrangler dev (:8787): skolia → local workflow run (skolia-ingest) → container
                                              └── local D1, R2 ◄── S3 API ──────────┘
```

`wrangler dev` runs all three Workers (public API, internal API capabilities and ingest) from their configs, with local D1, R2 and Workflows in `api/.wrangler/state`, and runs each language's ingest container in Docker from the image Nix builds (`analysis/flake.nix`), which `just images` loads as `skolia-ingest-{lang}:dev` (`analysis/image/Dockerfile` is just that image). The container reaches the local bucket through the ingest Worker, as deployed (`Blobs` in `ingest/src/main.ts`). `api/.env` and `ingest/.env` set each Worker's local vars (wrangler dev loads the one beside each config; a `.dev.vars` there would replace it).

Once: install Nix, direnv (with nix-direnv) and Docker, and run `direnv allow` in the repo. `.envrc` loads the flake's dev shell, which puts `just`, terraform, sops and age on PATH (`flake.nix`), and tells sops where your age key is. The images and lexicons are `x86_64-linux` builds. On a Mac that needs [Determinate Nix](https://docs.determinate.systems/), whose native Linux builder builds them: run `determinate-nixd login` (the builder needs a FlakeHub login). Everywhere, add the Nix cache CI pushes to, which has everything but the models, to `/etc/nix/nix.custom.conf` (Determinate Nix) or `/etc/nix/nix.conf`, and restart the Nix daemon:

```
extra-substituters = https://nix-cache.andyyu.io
extra-trusted-public-keys = nix-cache.andyyu.io-1:+SGDInebCOChTtOfCeGffBw3qjb73Sq/FSDIj4K+CbU=
```

`just dev` and `just e2e` install the JavaScript packages (`just install`) and build everything else they need.

```fish
direnv allow                 # once: .envrc loads the dev shell
just dev                     # http://localhost:5173 (Vite), or :8787 for the built reader; the lexicon app on :5174
just e2e                     # fresh local state, lexicon samples: the end-to-end tests (just e2e staging: against staging)
```

- `just e2e` needs port 8787 free, so stop `just dev` first. Its log is `api/.wrangler/e2e.log`.
- `just dev` and `just e2e` first run `just images`, which loads an image into Docker only when Docker doesn't have it under its Nix hash yet. The first build downloads the models (about 2 GB per language) and gets the rest from the Nix cache; what the cache doesn't have needs the lexicon inputs (`scripts/fetch_inputs.sh`, which needs `wrangler login`). Both then load each language's cards lexicon into local D1 (`just load-lexicon local`), skipping one D1 already has.
- The images are `linux/amd64` only, as wrangler dev (4.151.2) builds and pulls containers for amd64, so on Apple Silicon they run under emulation. Morfeusz is PyPI's `morfeusz2` x86-64 wheel, with SGJP's dictionary from the same release (1.99.15, 2026-06-01).
- On a phone on the same network: `pnpm --filter @skolia/reader dev --host` and open the address it prints.
- Without signing in you can read, but not import or make flashcards. `just dev` writes the dev OAuth client's credentials (infra/README.md), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, to `api/.env.local` (git-ignored, loaded with `api/.env`) if it's missing, decrypting them from `secrets/dev.env` with sops and your age key. Without them only API keys sign in (`just e2e` writes one for the system user). Sign in from http://localhost:5173, the origin `BASE_URL` names.
- Your age key: run `mkdir -p ~/.config/sops/age && age-keygen -o ~/.config/sops/age/keys.txt` and send its public key (`age1…`) to a developer who has one. They add it to `.sops.yaml` and run `sops updatekeys secrets/dev.env`, and commit both. `.envrc` tells sops about `~/.config/sops/age/keys.txt`, which sops on macOS doesn't look in, unless `SOPS_AGE_KEY_FILE` is set. Removing someone is removing their key and running `sops updatekeys` again, then rotating the dev client's secret, as the old ciphertext stays in git history.

## API and reader (TypeScript)

```fish
pnpm -r check                # tsc (api), svelte-check (reader)
pnpm -r test                 # node --test; api's pretest builds api/dist
just fmt                     # Oxfmt, ruff and terraform fmt; just check fails on anything they'd change
```

Oxfmt formats the workspace packages and infrastructure configuration. Oxlint checks JavaScript, TypeScript and Svelte script blocks. Both run in `just check`.

Nothing is faked. The `*.workerd.test.ts` files load the built Worker (`api/dist`, what wrangler deploys) into wrangler's test harness (`api/src/testing/harness.ts`), which runs it in workerd with local D1, R2, queue and Durable Objects. The route tests call the app with the real adapters over those bindings and Better Auth on the local D1. A test-only Worker (`api/src/testing/ingest-recorder.ts`) consumes the local queue so the tests can see what was queued. `just test` builds first. The `*.workerd.test.ts` files need both Node and Workers types, so they have their own `tsconfig.workerd-test.json`.

Each user's data lives in their own Durable Object (`api/src/worker/user.ts`), addressed by their user id, with plain SQL written where it's used. To change the schema, add the next numbered file to `api/src/user/migrations/` exporting `up` and `down` SQL, and list it in `index.ts` with its version and name; never edit, rename or remove a migration that has been deployed.

The runner (`api/src/user/migrator.ts`) keeps an append-only `migration_log` in each object: every up and down adds a row with the SQL's SHA-256, and triggers refuse updates and deletes. The current version is the log replayed. Before migrating it checks that every applied migration is still in the code with the same name and checksum, and stops with a `MigrationError` if not, rather than run against a schema it doesn't know. Each migration runs in its own transaction with its log row. An object migrates up to the latest version when it starts, before any request; it never migrates down by itself, so to deploy code older than an object's schema, first `User.migrate(version)` it down. `User.migrationStatus()` returns the version, the log and any problems. Durable Objects don't allow `PRAGMA user_version`, hence the table. The migrations are `.ts`, not `.sql`, because wrangler would upload `.sql` imports as separate modules and Terraform uploads only `main.js`. Tables keyed by text are `WITHOUT ROWID` (one B-tree instead of a rowid table plus its primary-key index).

The API D1 and User Durable Object start at `0001_initial`. These baselines require fresh storage; they do not upgrade the old migration histories. `api/schema/api.sql` and `api/schema/user.sql` are full schema snapshots exported from fresh workerd stores (including DO migration bookkeeping, excluding platform metadata). After a schema change, run `just build` and `UPDATE_SCHEMA_SNAPSHOTS=1 pnpm --dir api exec node --test src/schema-snapshot.workerd.test.ts`, then review the SQL diff. The same test without the flag verifies the snapshots.

**Foreign keys.** Cloudflare D1 and SQLite-backed Durable Objects enforce declared foreign keys; unlike standalone SQLite, they do not require enabling `PRAGMA foreign_keys` at connection setup. The workerd tests exercise rejection of orphan inserts and run `PRAGMA foreign_key_check` on the fresh stores. To audit existing API D1 data, run `infra/wrangler.sh staging d1 execute DB --remote --command 'PRAGMA foreign_key_check'` (use `production` for production). No rows means no violations of declared foreign keys in that database. Each User Durable Object has its own database and needs a separate check; a D1 audit does not cover them. This is a read-only scan for maintenance, not a request-path check. For any new standalone SQLite writer with foreign keys, enable `PRAGMA foreign_keys = ON` on every connection before starting a transaction and verify it returns `1` when queried.

Background migrations change **data**, not schema. Add a numbered TypeScript script to `api/src/worker/background-migrations/` and append its version and stable name to `index.ts`; keep deployed scripts unchanged and fix them with a new version. Schema prerequisites belong in `api/migrations/` and deploy first. Each script processes a bounded batch and returns an opaque cursor and `done`. It must be idempotent: data writes happen before the runner saves the cursor, so crashes can replay a batch. Never read or count an unbounded table; seek an index from the cursor. Preserve concurrent live writes, for example with insert-if-absent.

The public API's (`api/wrangler.jsonc`) once-a-minute Cron Trigger runs one batch of the first unfinished background migration in staging, production and previews. D1's `background_migration` records each version's cursor, start, update and completion times. A five-minute lease excludes overlapping runners; a failed batch keeps its cursor and retries next tick, and a killed Worker becomes retryable when its lease expires. Completion is permanent. The public API deploys after its status publishers, so a new backfill cannot start before those publishers are live. Deploys and requests don't wait for these scripts; readers must work with partially migrated data until completion. Inspect progress with `infra/wrangler.sh <env> d1 execute DB --remote --command 'SELECT * FROM background_migration WHERE version = 1'` and failures in Workers Logs under `skolia.background-migrations`. Locally, invoke the scheduled handler with wrangler's `--test-scheduled` support; workerd tests call the same runner over real D1 and R2.

Every table, in D1 and in the Durable Objects, is `STRICT`. SQLite has no date type, so timestamps are `TEXT` in `toISOString()`'s format (`2026-11-07T00:00:00.000Z`), which sorts in time order; each has `CHECK (col IS strftime('%Y-%m-%dT%H:%M:%fZ', col))`, which refuses any other format (`IS`, not `=`, so that a value `strftime` can't read fails rather than passes). SQLite can't change an existing table's type or constraints, so a D1 migration that does rebuilds the table, as `0003_strict.sql` does.

Request bodies, the blobs ingest writes, and database rows are checked with the Zod schemas in `lib/ts/schemas.ts`, and responses are described by them; `lib/ts/api.ts` takes its types from them with type-only imports, so the reader doesn't bundle Zod. Import Zod as `import * as z from "zod"`: `import { z } from "zod"` keeps all of Zod in the Worker bundle, its locales included (807 KiB vs 1163 KiB). esbuild, which wrangler bundles with, can only drop the parts of a namespace it imports itself, and zod's `z` is a namespace it re-exports. `api/src/bundle.test.ts` fails when the gzipped Worker grows past its budget; raise the budget when the growth is wanted.

Both are strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). The API uses TypeScript 7; the reader stays on 6 because svelte-check, which type-checks the `.svelte` components, supports TypeScript 5 and 6 only (move it to 7 when svelte-check does). The tests run the `.ts` files directly with Node's type stripping (wrangler bundles them for Workers); that also means TypeScript-only syntax (enums, parameter properties) isn't allowed (`erasableSyntaxOnly`).

The language-specific parts the reader shows (paradigm layout, case explanations, Walenty frames) are in `lib/ts/lang/<lang>/`, behind the `Language` interface in `lib/ts/lang/types.ts`; the reader only renders them.

After changing a Python schema (`schema.py`, `lexicon/schema.py`, `ingest/schema.py`), regenerate the TypeScript types and their Zod schemas; `tests/test_ts_types.py` fails until you do:

```fish
cd analysis; and uv run python scripts/gen_ts_types.py > ../lib/ts/schema.gen.ts; and uv run python scripts/gen_ts_types.py zod > ../lib/ts/schema.zod.gen.ts
```

The API's OpenAPI spec is made from its routes (`api/src/openapi.ts`): requests from their validators, responses from each route's `responds(…)`. The tests hold the spec to the API: with `checkResponses`, a response with a status or JSON its route's spec doesn't describe is a 500. `just openapi` writes it to `api/openapi.json`, which `src/openapi.test.ts` checks is current, and the Worker serves it at `/api/openapi.json`, with Scalar's page at `/api/scalar` (and `/api/docs`) and Redoc's at `/api/redoc`.

## Analysis (Python)

Needs [uv](https://docs.astral.sh/uv/). uv reads `.python-version` and installs Python 3.12 if needed. `analysis/`, `lexicon/` and `lib/py/` are one uv workspace (`pyproject.toml`, `uv.lock` and `.venv` at the root), so the lexicon's Nix build takes only `lexicon/`, `lib/py/` and their dependencies, not the analysis's.

```fish
cd analysis
uv sync                      # runtime + dev dependencies
```

Each language is a package under `src/skolia_analysis/lang/` (`lang/pl/`: COMBO, case reasons; `lang/ru/`: COMBO; `lang/en/`, `lang/fr/` and `lang/zh/`: Stanza), using Morfeusz, NKJP tags and Walenty from `lib/py/src/skolia/pl/`; each language's lexicon conversion is `lexicon/src/skolia_lexicon/lang/{lang}.py`. The rest of the code is language-neutral and reaches a language through `plugin.py`. Its tests and scripts sit in `tests/pl/` and `scripts/pl/`.

Models download on first use:
- COMBO (the default): from Hugging Face into `~/.cache/huggingface/hub`
- Stanza Polish: 344 MB for `stanza` (Stanza 1.15), more for `stanza-accurate` (adds HerBERT from Hugging Face), in `~/Library/Caches/stanza/<version>/resources` on macOS

### Run

```fish
echo "Idę do starego psa." | uv run skolia-analyze --lang pl --indent 2
echo "Idę do starego psa." | uv run skolia-analyze --lang pl --model combo --format conllu
uv run skolia-analyze --help
```

Text on stdin, the analysis on stdout (blob JSON, or CoNLL-U with `--format conllu`).

- `--model` picks the parser: `combo` (default, most accurate), `stanza-accurate`, `stanza` (fastest). Scores are in `analysis/EVALUATION.md`.
- `--snap` sets how a parser reading the dictionary doesn't allow is replaced (`reconcile.py`); `none` turns it off.
- `--expressions file.json` matches multi-word expressions (format in `--help`); `--no-candidates` skips Morfeusz.

### Test, lint, typecheck

```fish
uv run pytest -q
uv run --locked ruff check . ../infra/*.py    # add --fix to apply safe fixes
uv run --locked ruff format . ../infra/*.py   # add --check to report only
uv run pyright               # strict type check of src, tests, scripts
```

From the repo root, run the same Python checks as CI:

```fish
just check-project analysis
```

Pyright is strict: no untyped parameters, no `Unknown` types. Stanza, Morfeusz and COMBO ship no type information, so `typings/` holds hand-written stubs for the parts we use, and each parser backend checks labels at runtime with `ud.py`. Update the stubs if we start using more of a library.

`scripts/vendor/` holds third-party code (the CoNLL 2018 evaluator) and is excluded from lint and type checks.

For Rust, install the Clippy component with `rustup component add clippy` and run
`just lint-rust path/to/Cargo.toml` from the repo root. It checks all workspace targets
and features and treats warnings and Clippy's pedantic lints as errors. CI can run
this recipe once the repository has a Cargo manifest.

### Evaluate against a treebank

The scripts in `scripts/` measure the analyser against UD Polish PDB, a hand-annotated treebank. Download it once (35 MB, not committed):

```fish
mkdir -p ~/data/ud_pdb
for s in train dev test
    curl -fsSL -o ~/data/ud_pdb/pl_pdb-ud-$s.conllu https://raw.githubusercontent.com/UniversalDependencies/UD_Polish-PDB/master/pl_pdb-ud-$s.conllu
end
```

The main one scores the whole analyser with the official CoNLL 2018 evaluator:

```fish
uv run python scripts/eval_ud.py ~/data/ud_pdb/pl_pdb-ud-dev.conllu --lang pl --snap none upos
uv run python scripts/eval_ud.py ~/data/ud_pdb/pl_pdb-ud-dev.conllu --lang pl --model stanza --cache ~/data/skolia-parse-cache --snap none lemma+upos upos nearest
```

It prints F1 for tokens, sentences, UPOS, XPOS, features, lemmas, UAS and LAS, one row per `--snap` policy. `--cache` keeps each model's parse so later runs skip the slow part. `--out DIR` keeps the CoNLL-U output. Update `analysis/EVALUATION.md` when a default changes.

Tune on dev, report on test: choose defaults by their dev scores so the test score stays an honest estimate.

Two narrower checks:

```fish
# is the hand-annotated reading among Morfeusz's candidates? (no parser involved, about 1 s)
uv run python scripts/pl/eval_candidates.py ~/data/ud_pdb/pl_pdb-ud-dev.conllu

# is the parser's reading among Morfeusz's candidates? (runs the full analyser)
uv run python scripts/pl/eval_parser_in_candidates.py ~/data/ud_pdb/pl_pdb-ud-dev.conllu
```

PDB is licensed CC BY-NC-SA 4.0 (non-commercial). Use it for evaluation only; don't ship it or anything derived from it.

### Lexicon

Public lookup clients fetch the current version at `GET /v1/lexicons/{lang}` and send it as `?version=…`
on each lookup by ID or spelling. Cloudflare caches successful pinned lookups for a day by URL and Worker
deployment, and browsers keep them for a year (`immutable`). Version discovery, unpinned
lookups, and errors use `Cache-Control: no-store`. The reader also reuses entry results in TanStack Query,
keyed by lemma ID and version.

A version is a hash of the rows `load-lexicon` copies into D1 (`content_version` in `infra/load-lexicon.py`),
so it changes exactly when an entry does, and a pinned URL's response never changes. Each build is loaded
into a D1 database of its own, never written again, and `deploy-lexicon` publishes it by deploying the
lexicon Worker bound to it (`lexicon-api/wrangler.template.jsonc`). Discovery then returns a new URL key for
every lookup in that language. An old pinned URL may still hit the edge or a browser's cache, with the old version's data. If it
reaches the Worker after the version has changed, it returns `409` and the client can rediscover the current
version. Browsers don't revalidate, so a change to the shape of a `/v1` response must be one an older reader
still reads (a new optional field); anything else is a new path.

Large inputs and outputs live in `data/` at the repo root (git-ignored). The lexicon and valency files the images ship are built by Nix (`flake.nix`) from the inputs pinned in `inputs.sha256`, kept in R2 (`skolia-lexicon-sources/{sha256}-{name}.zst`, `infra/shared/sources.tf`) because kaikki.org overwrites its extract in place. `scripts/fetch_inputs.sh` puts them in the Nix store (needs `wrangler login`); `just images` and `deploy-ingest` run it. To build one language's files by themselves:

```fish
scripts/fetch_inputs.sh pl
nix build .#lexicon-pl   # → result/pl.sqlite, in the lexicon Worker's D1 schema
```

The lexicon's version names the extract by its hash, so the same extract gives the same version on any machine. To move to a newer extract (this re-bundles every document once):

```fish
mkdir -p ../data/kaikki
curl -fsSL -o ../data/kaikki/kaikki.org-dictionary-Polish.jsonl https://kaikki.org/dictionary/Polish/kaikki.org-dictionary-Polish.jsonl
set -l sha (shasum -a 256 ../data/kaikki/kaikki.org-dictionary-Polish.jsonl | cut -d' ' -f1)
zstd -19 -T0 -c ../data/kaikki/kaikki.org-dictionary-Polish.jsonl | pnpm --dir ../api exec wrangler r2 object put skolia-lexicon-sources/$sha-kaikki.org-dictionary-Polish.jsonl.zst --pipe --remote
# then put $sha on the kaikki line of inputs.sha256
```

Polish words' recordings come from Wikimedia Commons as well as Wiktionary (`lexicon/commons.py`): a snapshot of the file names in its Lingua Libre and Polish pronunciation categories, pinned the same way. To take a newer snapshot (a few minutes, since Commons rate-limits):

```fish
uv run skolia-fetch-commons pl ../data/inputs/commons-recordings-pl.txt
set -l sha (shasum -a 256 ../data/inputs/commons-recordings-pl.txt | cut -d' ' -f1)
zstd -19 -c ../data/inputs/commons-recordings-pl.txt | pnpm --dir ../api exec wrangler r2 object put skolia-lexicon-sources/$sha-commons-recordings-pl.txt.zst --pipe --remote
# then put $sha on the commons-recordings-pl.txt line of inputs.sha256
```

`wrangler r2 object put` takes at most 300 MiB. The English extract is over that at `zstd -19` (320 MB) and under it at `zstd --ultra -22 --long=27` (281 MB, about 6 minutes); `zstd -d` reads a 2^27 window without any flag, so `fetch_inputs.sh` needs none.

Or build from a local extract (Polish takes about 30 s). `--data` is a directory with
`pl-valency.json` (`skolia-build-valency`), for the verbs' frames, and for Chinese, which needs them,
CC-CEDICT as `cedict_ts.u8` (from MDBG's `cedict_1_0_ts_utf-8_mdbg.zip`) and Unicode's Unihan database as
`Unihan.zip` (from a versioned UCD, https://www.unicode.org/Public/18.0.0/ucd/Unihan.zip, not `latest`):

```fish
uv run skolia-build-lexicon pl ../data/kaikki/kaikki.org-dictionary-Polish.jsonl ../lexicon-api/migrations ../data/lexicon/pl.sqlite --commons ../data/inputs/commons-recordings-pl.txt --data ../data/lexicon
uv run skolia-build-lexicon en ../data/kaikki/kaikki.org-dictionary-English.jsonl ../lexicon-api/migrations ../data/lexicon/en.sqlite
uv run skolia-build-lexicon fr ../data/kaikki/kaikki.org-dictionary-French.jsonl ../lexicon-api/migrations ../data/lexicon/fr.sqlite
uv run skolia-build-lexicon ru ../data/kaikki/kaikki.org-dictionary-Russian.jsonl ../lexicon-api/migrations ../data/lexicon/ru.sqlite
uv run skolia-build-lexicon zh ../data/kaikki/kaikki.org-dictionary-Chinese.jsonl ../lexicon-api/migrations ../data/lexicon/zh.sqlite --data ../data/lexicon
```

From the repo root, build or reuse the pinned lexicon and look up a lemma:

```sh
just lexicon-cli pl golić
just lexicon-cli pl ogolić --incoming
just lexicon-cli pl
```

With no lemma, the recipe prints the database path. It uses the Nix cache when
available. If the pinned inputs need to be fetched from R2, run `wrangler login`
first.

To inspect an existing SQLite file directly, run from `analysis/`:

```sh
uv run skolia-lexicon --db result/pl.sqlite golić
uv run skolia-lexicon --db result/pl.sqlite --incoming ogolić
```

Use `--db ../data/lexicon/pl.sqlite` for a manual build. The command prints JSON with
the entries it finds, each the whole Entry the lexicon Worker serves. `--incoming` finds
the relations pointing to a headword, even if it has no entry of its own. A lexicon file
built before the build wrote D1's schema has another one; rebuild it.

The file is what `infra/load-lexicon.py` loads into D1 (`lexicon/store.py`): each entry
row holds the whole Entry as JSON, with the relation, featureset and form_pronunciation
tables beside it.

To produce a document analysis for inspection:

```fish
uv run skolia-analyze --lang pl --data ../data/lexicon < text.txt > text.json
```

How many analysed words get a meaning:

```fish
uv run python scripts/eval_lexicon.py ../data/lexicon/pl.sqlite text.json
```

Wiktionary content is CC BY-SA 4.0. The lexicon Worker provides the source credits shown in the reader.

### Verb valency (case reasons)

The "Why genitive?" line uses Walenty, IPI PAN's valency dictionary (CC BY-SA 4.0): which cases each word's complements take. Download the 2018 plain-text release (MD5 `3fb7903751ba024d1c3ceaf1b3fd82dd`) and parse it into one typed JSON file (`lang/pl/walenty/model.py`; all 96,829 schemata of verbs, nouns, adjectives and adverbs plus the expansions, about 3 s, 35 MB):

```fish
mkdir -p ../data/walenty
curl -fsSL -o ../data/walenty/walenty_20180630-text.zip 'https://clarin-pl.eu/dspace/bitstream/handle/11321/586/walenty_20180630-text.zip?sequence=1'
unzip -q -o ../data/walenty/walenty_20180630-text.zip -d ../data/walenty/text
uv run skolia-build-valency ../data/walenty/text/walenty_20180630-text ../data/lexicon/pl-valency.json
echo "Nie mam czasu." | uv run skolia-analyze --lang pl --data ../data/lexicon --indent 2
```

The parser is strict: a construct or value the model doesn't know is an error, so a new Walenty release fails loudly until `lib/py/src/skolia/pl/walenty/vocabulary.py` or `model.py` covers it. `tests/pl/test_walenty.py` parses and re-renders the whole release when it's downloaded (every line must come back identical), and skips that test otherwise.

The Polish plugin reads it as `pl-valency.json` in the data directory (`--data`, or `SKOLIA_DATA` for ingest, set in `analysis/flake.nix`). Coverage and a sample of reasons to read:

```fish
uv run python scripts/pl/eval_case_reasons.py ~/data/ud_pdb/pl_pdb-ud-dev.conllu --cache ~/data/skolia-parse-cache --valency ../data/lexicon/pl-valency.json
```
