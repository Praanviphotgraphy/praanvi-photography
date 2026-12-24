# Praanvi Photography — Cloudflare Pages setup

**Production branch: `main`.** The repository's `master` branch is kept at the same commit as `main`. The GitHub Pages workflow remains available during the Cloudflare cutover.

## Included in this repository

- Existing full static photography website, service cards, flyers, booking form and existing portfolio.
- `/admin/`: an admin photo manager, protected by Cloudflare Access email One-time PIN.
- `/functions/api/[[path]].js`: public gallery read API and authenticated admin CRUD/upload API.
- `/functions/media/[[path]].js`: delivery of uploaded images from the private R2 bucket.
- `/migrations/0001_gallery.sql`: D1 schema and starter categories.

## A. Connect this GitHub repository to Cloudflare Pages

1. Sign in to Cloudflare and open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Authorize the Cloudflare Workers & Pages GitHub App for `Praanviphotgraphy/praanvi-photography`.
3. Select this repository.
4. Set **Production branch** to `main`.
5. This is a plain HTML site: leave the build command blank (or use `exit 0`) and set the build output directory to `.`.
6. Save and deploy. Cloudflare will provide a `*.pages.dev` hostname.

Official guide: https://developers.cloudflare.com/pages/get-started/git-integration/

## B. Create the data resources

### D1

1. In **Workers & Pages → D1 SQL Database**, create `praanvi-gallery`.
2. Open its SQL Console and execute all of `migrations/0001_gallery.sql`.

### R2

1. In **R2 Object Storage**, create `praanvi-gallery-media`.
2. Keep this bucket private. The site serves approved gallery images through its Pages Function at `/media/*`.

## C. Bind D1 and R2 to Pages

Open the Pages project → **Settings → Functions → Bindings** and add for Production:

| Binding | Variable | Resource |
|---|---|---|
| D1 database | `DB` | `praanvi-gallery` |
| R2 bucket | `MEDIA` | `praanvi-gallery-media` |

Save and redeploy after setting bindings.

## D. Configure email OTP using Cloudflare Access

1. Open **Zero Trust → Settings → Authentication → Login methods** and enable **One-time PIN**.
2. Create a **Self-hosted** Access application for the Pages hostname covering `/admin*`.
3. Create another Self-hosted Access application for the same hostname covering `/api/admin/*`. Protecting the API is mandatory; do not only protect the dashboard page.
4. For both applications, create an **Allow** policy with **Include → Emails** and enter only your administrator email address(es).
5. Add **Require → Login methods → One-time PIN**. Do not use **Include → Everyone** or **Include → Login methods** alone.
6. Copy the **Application Audience (AUD) Tag** for both applications.

Cloudflare's OTP codes are single-use and expire after 10 minutes. See: https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/

## E. Configure Pages variables

In Pages project → **Settings → Variables and Secrets**, add:

| Variable | Value |
|---|---|
| `ACCESS_TEAM_DOMAIN` | Team domain only, e.g. `your-team.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | Both AUD tags, comma-separated |
| `ADMIN_EMAILS` | Exact allowed admin email(s), comma-separated and lowercase |

Use encrypted secrets for these values. The email list must exactly match Cloudflare Access Allow policies.

## F. Test securely before moving the public domain

1. Open `https://YOUR-PROJECT.pages.dev/admin/` in a private browser.
2. Confirm Cloudflare Access asks for an email and sends a one-time PIN.
3. Confirm an unapproved email cannot enter.
4. Upload one small JPG/WebP, publish it, and confirm it appears in **Latest Studio Galleries** on the Pages site.
5. Set an image as a service-card cover and check the matching service card.
6. Test editing, unpublishing and deleting.
7. If the D1/R2 resources are not yet configured, the current static portfolio stays visible; the new managed gallery will show a connection message.

## Important notes

- The existing GitHub Pages deployment remains in place until the Cloudflare Pages site has been configured and tested. Cloudflare's `*.pages.dev` URL is a different hostname from `praanviphotgraphy.github.io`.
- To keep a branded address during the cutover, connect a custom domain you own to Cloudflare Pages. A `github.io` hostname cannot be transferred to Cloudflare.
- Uploads support JPG, PNG and WebP, maximum 15 MB each, up to 30 per batch.
- Only published photos are returned by the public gallery API. Unpublished photos remain private in the database; R2 object keys are random UUIDs and the media route only serves objects under `gallery/`.
- The backend verifies Cloudflare Access JWT signature, issuer, expiry, audience and email on every admin API request. Keep the Access application and API protection enabled.
- Free usage is quota-limited; monitor account usage before uploading large collections.
