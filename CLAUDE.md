@AGENTS.md

# 韻辞典 (rhyme-dict-web)

A statically-exported Next.js site that presents a corpus dictionary of Japanese
rap / pop lyrics, classifying their rhyme (韻) patterns phonologically. Content is
authored as Markdown files under `data/`; the app parses them at build time and
renders browsable pages for songs, artists, and the 9-chapter classification system.

> **Read `AGENTS.md` first (imported above).** This repo pins **Next.js 16** / **React 19**.
> APIs and conventions differ from older Next.js — consult `node_modules/next/dist/docs/`
> before writing framework code, and heed deprecation notices.

## Tech stack

- **Next.js 16.2.6** (App Router) with **static export** (`output: 'export'`) — production only
- **React 19.2**
- **TypeScript 5** (strict mode), path alias `@/*` → `src/*`
- **Tailwind CSS v4** (via `@tailwindcss/postcss`; imported through `@import "tailwindcss"` in `globals.css`)
- **gray-matter** — YAML frontmatter parsing for `data/*.md`
- **kuromoji** — Japanese morphological tokenizer, used server-side to generate furigana readings
- **remark** / **remark-html** — Markdown (listed as deps; parsing is mostly hand-rolled regex)
- Deployed to **GitHub Pages** under basePath `/rhyme-dict-web`

## Commands

```bash
npm run dev      # dev server at http://localhost:3000 (NO static export → dynamic routes work)
npm run build    # production build → static export to out/ (this is what CI runs)
npm run start    # serve a production build
npm run lint     # eslint (flat config: eslint.config.mjs, extends next/core-web-vitals + next/typescript)
```

There is **no test suite**. `npm run build` is the primary correctness gate — it
type-checks, lints, and statically renders every route, so a bad data file or type
error fails the build. Always run it before committing.

## Architecture

The site is **data-driven at build time**. There is no database and no runtime API:
Markdown in `data/` is the single source of truth, parsed by `src/lib/*` into typed
objects, then rendered by Server Components. Interactive bits are small Client Components.

### Data layer (`data/` → `src/lib/`)

Three content directories, each with a matching parser in `src/lib/`:

| Directory | Parser | Produces | Notes |
|-----------|--------|----------|-------|
| `data/曲/` (songs) | `parseSong.ts` | `Song[]` | YAML frontmatter + `` ```text `` lyric block + `### 韻グループ N:` analysis sections |
| `data/分類/` (chapters) | `parseChapter.ts` | `Chapter[]` | 9 fixed chapters; metadata hardcoded in `CHAPTER_META`, filtered against it |
| `data/アーティスト/` (artists) | `parseArtist.ts` | `Artist[]` | song table parsed from Obsidian-style `[[wikilinks]]` |

- All types live in `src/lib/types.ts` — `Song`, `Chapter`, `Artist`, `RhymeGroup`, `RhymeLine`, etc.
- Parsers read from disk with `process.cwd()`-relative paths and **swallow errors, returning `null`**;
  `getAll*()` helpers filter nulls out. A malformed file silently disappears rather than crashing the build.
- Parsing relies heavily on **hand-written regexes** matching a specific Markdown shape
  (e.g. `parseSong.parseRhymeGroups` expects `### 韻グループ N: <label> (M行・<chapter>)`, with
  `該当行:` / `音韻的工夫:` / `音響効果と既知の研究知見:` sub-sections). When you change the data
  format, update the corresponding regex — and vice versa.
- **Slugs are raw filenames** (Japanese text, no encoding), minus `.md`. Detail routes must
  `decodeURIComponent(slug)` before lookup (see `getSongBySlug`, artist/chapter pages). This
  was the source of past 404 bugs on static export — keep the decode.

### Presentation layer (`src/app/`, `src/components/`)

App Router routes (all statically generated via `generateStaticParams`):

- `/` — home: 9-chapter matrix + featured songs (sorted by strength)
- `/chapters`, `/chapters/[id]` — classification browser
- `/songs`, `/songs/[slug]` — song list (filter/sort UI) + per-song analysis
- `/artists`, `/artists/[slug]` — artist index + per-artist discography

Key components (`src/components/`):

- `VowelBar.tsx` — the core visualization. Renders a song's vowel skeleton as colored bars
  and each rhyme line as an SVG line-chart aligned column-by-column with kana-annotated text.
  Vowel→color/height mapping lives in `MORA_CONFIG`; kana→vowel in `KANA_VOWEL`. Also exports
  `computeMatchPositions` (which mora columns are shared across a group's lines, right-aligned)
  and `maxPatternLength`. Moras are **right-aligned** so shared rhyme tails line up.
- `LyricHighlighter.tsx` — `'use client'`; interactive rhyme-group highlighting over full lyrics
- `ChapterMatrix.tsx`, `SongCard.tsx`, `SongListClient.tsx` (`'use client'` filter/sort)

**Server vs. client:** pages are async Server Components. kuromoji tokenization
(`src/lib/furigana.ts`) runs **only server-side** — the song page pre-computes readings for
every rhyme line and passes them down as props (`readings`). Anything using `useState`
(highlighter, song list filters) is a small `'use client'` island. Do not import
`furigana.ts` / `fs`-based parsers into client components.

### Styling

Dark theme via CSS custom properties in `globals.css` (`--bg-base`, `--tx-1`, `--bd`, …).
Rhyme-group colors come from `src/lib/rhymeColors.ts` (`RHYME_COLORS` palette cycled by group
index; `AXIS_COLORS` for the three chapter axes: 子音軸=blue, 母音軸=green, 構造軸=yellow).
Prefer these tokens/helpers over ad-hoc colors. UI copy is in Japanese.

## Data model conventions

### Song frontmatter (`data/曲/{Artist} - {Title}.md`)

```yaml
---
code: "HH_R_SUNTRA"          # internal id
artist: "Creepy Nuts"
title: "サントラ"
year: 2020
genre: "HH"                   # HH / JP-POP / R&B / ROCK …
main_type: "A+F+H"
strength: 5                   # 1–5, drives featured/sort ordering
vowel_skeleton: "a-i-a-u-…"   # hyphen-separated moras (a/i/u/e/o + N=ん, Q=っ)
consonant_class: "X"
primary_cluster: 5            # 1–9, matches the chapter number
cluster_name: "⑤広狭韻"       # one of the 9 chapter names
existence_status: "not_checked"
confidence: "high"
spotify_url: ""
rhyme_patterns: ["o-a-a-…", …]
tags: ["corpus", "genre/HH", …]
---
```

Body sections consumed by the parser: `## 歌詞` with a `` ```text `` fenced lyric block, and
`## 韻分析` containing `### 韻グループ N: <label> (<M>行・<chapter>)` blocks whose `該当行:` list
uses `N. 「line text」` / `末尾母音: <pattern>` pairs. `_TEMPLATE_HH_NEW_*.md` files are empty
template slots — they parse out (blank `artist`) and are excluded by `getAllSongs`.

### The 9-chapter classification (`data/分類/`)

Chapters are a **fixed set** keyed by name in `parseChapter.CHAPTER_META` — a chapter file only
appears if its `chapter_name` matches a known key. Three axes:

- **子音軸 (consonant):** ①同位置韻 ②同方法韻 ③清濁韻
- **母音軸 (vowel):** ④連韻 ⑤広狭韻 ⑥音色韻
- **構造軸 (structure):** ⑦重ね韻 ⑧特殊モーラ韻 ⑨越境韻

### Mora / vowel encoding

Patterns are hyphen-joined moras. Vowels `a i u e o`; special moras `N` (撥音 ん) and
`Q` (促音 っ). `VowelBar.MORA_CONFIG` maps each to a color and a bar height representing mouth
openness (a = most open/tall, i = most closed/short).

## Skills (`rhythm_skills/`)

`.claude/settings.json` sets `"commandsDirectory": "rhythm_skills"`, exposing these as
`/{name}` slash commands (documentation is in Chinese; see `rhythm_skills/README.md`):

- `/新增曲目` — add a new song entry (create `data/曲/` file + update artist file)
- `/同步数据` — sync `.md` files from an external Obsidian vault into `data/`
- `/部署` — build and push to GitHub Pages
- `/韻统计报告` — corpus statistics summary
- `/查找相似曲目` — find similar songs by vowel skeleton / chapter
- `/检查数据质量` — scan data files for missing fields / format problems

> These skill docs contain **user-machine-specific absolute paths** (e.g. an Obsidian vault
> path, `git push origin main`). This repo is worked on via branches/PRs — treat those paths and
> the direct-push steps as illustrative, not literal, and follow the git workflow below instead.

## Deployment

`.github/workflows/deploy.yml` builds on push to `main` and publishes `out/` to GitHub Pages
(`npm ci` → `npm run build` → `touch out/.nojekyll` → upload-pages-artifact → deploy-pages).

`next.config.ts` details that matter:
- `output: 'export'` is applied **only in production** — dev keeps dynamic routing.
- `basePath` / `assetPrefix` = `/rhyme-dict-web` — required for correct asset URLs on Pages.
  Dropping this breaks styling/links on the deployed site.
- `images.unoptimized: true` (static export has no image optimizer).

## Working in this repo

- **Adding/editing corpus data:** put Markdown in the right `data/` subdir following the shapes
  above; run `npm run build` to confirm it parses and renders. If you change a Markdown structure,
  update the matching regex in `src/lib/parse*.ts`.
- **Filenames are the API:** a song's URL slug is its filename. Keep `{Artist} - {Title}.md`, and
  keep the `artist` field consistent with `data/アーティスト/{Artist}.md`.
- **New keys/fields:** thread them through `src/lib/types.ts` and the parser's field defaults
  (parsers use `data.foo ?? <fallback>` so missing keys degrade gracefully).
- **Framework code:** check the bundled Next.js 16 docs before using Router/metadata/config APIs.
- Prefer existing style tokens (`globals.css` vars, `rhymeColors.ts`) and the existing
  Server-Component-by-default pattern; add `'use client'` only for genuinely interactive leaves.

## Git workflow

Develop on the designated feature branch, commit with clear messages, and push with
`git push -u origin <branch>`. Do **not** open a pull request unless explicitly asked, and never
push directly to `main` without permission — `main` is the deploy trigger.
