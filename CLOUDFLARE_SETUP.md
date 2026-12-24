# Praanvi Photography — Cloudflare Pages setup

**Production branch: `main`.** Keep `master` synchronized with `main`. GitHub Pages remains available during the cutover.

## Included
- Existing full photography website, services, flyers, booking form and portfolio.
- `/admin/`: gallery manager protected by Cloudflare Access email One-time PIN.
- Pages Functions: public gallery API, authenticated admin API, and published-only public media delivery.
- D1 schema and starter categories in `migrations/0001_gallery.sql`.

## 1. Connect GitHub to Cloudflare Pages
1. In Cloudflare, open Workers & Pages → Create application → Pages → Connect to Git.
2. Authorize the Cloudflare Workers & Pages GitHub App for `Praanviphotgraphy/praanvi-photography`.
3. Select the repository and set **Production branch** to `main`.
4. This is a plain HTML site. Leave the build command blank (or `exit 0`) and set the output directory to `.`.
5. Deploy and note the `*.pages.dev` hostname.

Guide: https://developers.cloudflare.com/pages/get-started/git-integration/

## 2. Create D1 and R2
- Create D1 database `praanvi-gallery` and execute `migrations/0001_gallery.sql` in its SQL Console.
- Create R2 bucket `praanvi-gallery-media`. Keep it private.

## 3. Add Pages bindings
In Pages project → Settings → Functions → Bindings, add Production bindings:
| Type | Binding name | Resource |
|---|---|---|
| D1 | `DB` | `praanvi-gallery` |
| R2 | `MEDIA` | `praanvi-gallery-media` |

Save and redeploy after adding bindings.

## 4. Enable email OTP with Cloudflare Access
1. In Zero Trust → Settings → Authentication → Login methods, enable **One-time PIN**.
2. Create a Self-hosted application for the Pages hostname covering `/admin*`.
3. Create a second Self-hosted application for `/api/admin/*`. Protect the APIs, not only the dashboard.
4. For each application, create an Allow policy with Include → Emails and specify only the admin email address(es).
5. Add Require → Login method → One-time PIN. Never use an Everyone rule.
6. Copy each application's **Application Audience (AUD) Tag**.

Guide: https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/

## 5. Set Pages variables/secrets
Add these to Production under Pages project → Settings → Variables and Secrets:
| Name | Value |
|---|---|
| `ACCESS_TEAM_DOMAIN` | Team domain, e.g. `your-team.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | Both AUD tags, comma-separated |
| `ADMIN_EMAILS` | Exact allowed administrator email(s), comma-separated lowercase |

Use encrypted secrets. Emails must match the Access Allow rules.

## 6. Test
1. Visit `https://YOUR-PROJECT.pages.dev/admin/` in a private browser.
2. Verify email OTP login and test that an unapproved email is blocked.
3. Upload a small test JPG/WebP, publish, then confirm it appears in Latest Studio Galleries.
4. Unpublish it and confirm its public `/media/*` URL returns 404. Admin previews remain behind the protected API.
5. Test edits and deletion before connecting your custom domain.

## Important
- GitHub Pages and Cloudflare Pages are different hostnames. The current `github.io` hostname is not moved by connecting Cloudflare Pages; attach a custom domain you own for the Cloudflare-hosted production site.
- Uploads: JPG/PNG/WebP, max 15 MB each, up to 30 per batch.
- Public media URLs are served only when the matching D1 row is published. Admin image previews use a protected API route.
- Monitor Cloudflare free-tier quotas and usage.
