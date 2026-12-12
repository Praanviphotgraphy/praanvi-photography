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

- `assets/logo.png` — transparent landscape wordmark (red camera + text), used in navbar + footer.
- `favicon.ico` (repo root) and `assets/icon.png` (512×512 square, white bg) — derived from the logo.
- To regenerate after a logo change: save the new image as `assets/logo-transparent.png` (white background removed) and run `node tools/process-logo.js` (zero-dependency; trims borders, writes `logo.png`, `icon.png`, `favicon.ico`), OR use Python/PIL at `C:\Python310\python.exe` (white→transparent, trim, resize to 900px wide, build icon + ico). Then commit + push.
- The navbar keeps a text span "Praanvi Photography" beside the image; dropping it is a one-line removal in `index.html` if the user wants the image alone.

## Files

- `index.html` — the whole site (single page)
- `style.css` — all styles (logo sizing: `.logo-img` / `.footer-logo`)
- `assets/` — logo images
- `tools/process-logo.js` — logo regeneration tool (Node, zero-dep)
- `.github/workflows/pages.yml` — auto-deploy on push to main
- `.nojekyll` — required for GitHub Pages; do not delete
