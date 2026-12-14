# Online Android APK builds

The optional online build uses a Cloudflare Worker as the API relay, Cloudflare R2
for temporary project files, and GitHub Actions to run Gradle. The Worker has no
always-on server to maintain. Uploaded ZIPs and generated APKs are not committed
to the repository or stored as GitHub Actions artifacts.

The relay accepts uploads up to 100 MB, matching Cloudflare's Free request-body
limit, applies an approximate limit of five build requests per IP per minute, and
allows only one active build at a time. If a build stops without reporting its
result, its lock expires after one hour. R2 stores each job under a random ID;
the input is deleted after a successful build. Add an R2 lifecycle rule to delete all `jobs/` objects after one day. The
APK is a debug build signed with the standard Android debug key, not a Play Store
release.

## Free-plan and account notes

Cloudflare currently lists 100,000 Workers requests per day on the Free plan. R2
includes 10 GB-month of Standard storage, one million Class A operations, ten
million Class B operations, and free egress per month. Typical use should be well
within those quotas, but quotas and terms can change.

**R2 activation uses a subscription checkout flow. Cloudflare's documentation
does not guarantee that checkout or account verification will work without a
payment method or phone verification. Stop before entering payment details if
you do not want to provide them.** Workers Free and R2's included usage are not
the same as a promise of free, uninterrupted hosting forever.

## 1. Create an R2 bucket

In the Cloudflare dashboard, open **Storage & databases → R2 → Overview** and
create a bucket named `dante-packager-apk-jobs`. R2 may ask you to complete its
subscription checkout before the bucket can be created.

In the bucket's **Settings → Object Lifecycle Rules**, add an enabled rule:

- Prefix: `jobs/`
- Action: delete objects after 1 day

R2 lifecycle deletions are asynchronous and may take up to 24 hours after the
expiration time to complete.

## 2. Configure and deploy the Worker

From the repository root, edit [`wrangler.toml`](../../../wrangler.toml):

- Set `ANDROID_RELAY_ALLOWED_ORIGINS` to the exact origin of the deployed website
  (scheme and hostname only, no path or trailing slash).
- Set `ANDROID_RELAY_GITHUB_REF` to the repository's default branch.
- Confirm the R2 bucket name matches the bucket you created.
- If Cloudflare reports that rate-limit namespace `917463281` is already in use,
  change it to another unused integer.

The GitHub workflow must be present on the repository's default branch before it
can be dispatched. The current workflow filename is `build-android-apk.yml`.

Install Wrangler if needed, authenticate to Cloudflare, then create the bucket
and deploy the Worker:

```bash
npx wrangler@latest login
npx wrangler@latest r2 bucket create dante-packager-apk-jobs
npx wrangler@latest deploy
```

If the bucket already exists, skip the bucket creation command. After deployment,
copy the Worker URL shown by Wrangler; it usually looks like
`https://dante-packager-apk-relay.<account>.workers.dev`.

## 3. Add secrets

Generate a random shared secret locally:

```bash
openssl rand -hex 32
```

Add these secrets to the Worker without putting their values in source control:

```bash
npx wrangler@latest secret put ANDROID_RELAY_TOKEN
npx wrangler@latest secret put ANDROID_RELAY_GITHUB_TOKEN
```

Use the random secret for `ANDROID_RELAY_TOKEN`. For
`ANDROID_RELAY_GITHUB_TOKEN`, use a fine-grained GitHub token with **Actions:
read and write** permission for this repository. The token is stored in the
Worker and is never sent to the browser.

Add the same `ANDROID_RELAY_TOKEN` as a **repository secret** in GitHub:
**Settings → Secrets and variables → Actions**.

## 4. Connect the website and workflow

In the GitHub repository's **Settings → Secrets and variables → Actions → Variables**,
add:

- `ANDROID_RELAY_URL`: the deployed Worker URL.
- `ANDROID_APK_BUILD_URL`: the same Worker URL.

The first variable is used by GitHub Actions to fetch the ZIP and return the APK.
The second is embedded in the website when Pages is built. Re-run the deploy
workflow after adding it.

Select the Android environment and press **Package**. The browser uploads the
Capacitor bundle to the Worker, which stores it in R2 and dispatches GitHub
Actions. The browser polls the job and downloads the APK when it is ready. If
the website variable is not configured, the existing `.capacitor.zip` download
and local build instructions remain available.

Project files are temporarily handled by Cloudflare R2 and a GitHub-hosted
runner. The workflow suppresses build-tool output so project metadata is not
printed in public Actions logs; failures report a generic message instead.
