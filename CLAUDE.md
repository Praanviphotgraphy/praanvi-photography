# Praanvi Photography Website — Agent Instructions

This repo is a static GitHub Pages site. Live at:
https://praanviphotgraphy.github.io/praanvi-photography/

## Auto-publish: edit → commit → push (never manual uploads)

A GitHub Actions workflow (`.github/workflows/pages.yml`) deploys to GitHub Pages on every push to `main`. So for ANY website change requested by the user:

1. Edit files in this local clone.
2. `git add -A && git commit -m "..."` (repo identity already set: Praanvi Photography / praanviphotgraphy@gmail.com)
3. `git push origin main`
4. Verify: `curl` the live URL and confirm the change is served (GitHub Pages deploys in ~1 minute).

**Never** tell the user to manually upload files or edit files on github.com, and never say "re-upload these files". The push IS the publish step. Credentials are stored via Git Credential Manager, so pushes work without asking the user.

## Logo

- `assets/logo.png` — transparent **circular** mark (red camera icon on white, trimmed to a perfect circle), rendered in an `img` with `border-radius:50%` and fixed `width:height` in `.logo-img` / `.footer-logo`. Fits cleanly into a circle on the site.
- `favicon.ico` (repo root, 16/32/48) and `assets/favicon-32.png` — derived from the circular mark.
- `assets/icon.png` — older 512×512 square version, retained as fallback.
- To regenerate after a logo change: save the source mark as `assets/logo-mark-source.png`, then run Python/PIL at `C:\Python310\python.exe`: trim transparency, center on a square canvas, apply a perfect circular ellipse mask, save as `assets/logo.png`, then build `favicon.ico` (16/32/48) and commit + push. Navbar text span beside the image can be dropped with a one-line `index.html` edit if wanted.

## Files

- `index.html` — the whole site (single page)
- `style.css` — all styles (logo sizing: `.logo-img` / `.footer-logo`)
- `assets/` — logo images
- `tools/process-logo.js` — logo regeneration tool (Node, zero-dep)
- `.github/workflows/pages.yml` — auto-deploy on push to main
- `.nojekyll` — required for GitHub Pages; do not delete
