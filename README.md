# Praanvi Photography Website

Static website for **Praanvi Photography** — wedding, event & portrait photography in Gandhamguda, Hyderabad.

Free to host forever on GitHub Pages. No build step, no monthly fee.

## Live URL

https://praanvi-photgraphy.github.io/praanvi-photgraphy/

## How to edit

1. Edit files in the local clone at `C:\Users\Manohar\Desktop\praanvi-photography`
2. `git add -A && git commit -m "..." && git push origin main` — site auto-publishes in ~1 minute
3. Verify with `curl` the live URL

## Logo

- Circular red camera mark (from `assets/logo.png`) — fits perfectly in a circle
- `favicon.ico` (repo root, 16/32/48px) and `assets/favicon-32.png` — derived from the circular mark
- `assets/icon.png` — 512×512 square version for fallback

## Styling

- Font: **Great Vibes** (serif, elegant script) for logo text
- Secondary text: **Inter** (sans-serif, clean)
- Colors: dark primary (`--primary`) for text, gold accent (`--gold`) for highlights
- Logo sizing: 48×48px circle with 56×56px circular frame in footer

## Auto-publish

GitHub Actions (`.github/workflows/pages.yml`) deploys to GitHub Pages on every push to `main`. No manual uploads needed — just edit, commit, push.