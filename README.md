# Koizumi Live

Koizumi Live shows whether [小熊貓泉](https://www.twitch.tv/koizumi_000) is live on Twitch. When the channel is offline, it shows how long ago the latest broadcast **started**. The Traditional Chinese page works on desktop and mobile.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YCC3741/koizumi-live)

## Deploy to your Cloudflare account

1. Select **Deploy to Cloudflare** above. Sign in to your own Cloudflare and GitHub accounts. Choose the Cloudflare account that manages your domain.
2. Choose a name for your copy of the repository and the Worker. Create a new D1 database for the `DB` binding. Cloudflare replaces the all-zero database ID in `wrangler.jsonc` in your copy.
3. Check that the deploy command is `npm run deploy`. It applies the [D1 migrations](migrations/) before publishing the Worker, static files and one-minute Cron Trigger. No Twitch API key is required.
4. Select **Deploy**. Open the resulting site and visit `/api/status`. The first visit can fetch fresh data. Check that `checkedAt` advances after the schedule starts. [New schedules can take time to propagate](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

Cloudflare connects Workers Builds to **your copy**. Push future changes to its production branch. Changes here do not automatically update your site. See [how the deployment button works](https://developers.cloudflare.com/workers/platform/deploy-buttons/).

### Use your own domain

In **Workers & Pages**, open your Worker and select **Settings → Domains & Routes → Add → Custom Domain**. Enter an unused hostname such as `live.example.com` and confirm. Cloudflare manages DNS and the certificate. Keep any existing website on the root domain. You do not need a CNAME to the original developer's account.

Open the new hostname and its `/api/status` path. Once both work, you can disable the default URL by setting `workers_dev` to `false` in your copy and redeploying. See [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

## How it works

A Cloudflare Workers Cron Trigger checks the public [IVR channel endpoint](https://api.ivr.fi/v2/twitch/user?login=koizumi_000) once a minute. IVR is an independent source and its results may be delayed. The Worker stores one row in D1. It keeps the start of the latest broadcast across sign-off and uses the latest available broadcast history if it missed a session. It cannot reconstruct a stream that neither source observed.

The page reads `GET /api/status` on load and once per minute while visible. The timer uses server time and advances locally. Both live duration and elapsed time after sign-off count from the **start** of the broadcast. Dates use Asia/Taipei.

When there is no successful observation or the latest one is over 150 seconds old, a status request can check IVR directly. A conditional write to the existing D1 row reserves the attempt across all visitors. An additional check requires at least 60 seconds since the last attempt, including failed checks. Concurrent visitors briefly wait for the shared result. A newer scheduled check takes precedence over an older response. If no fresh result is available, the page reports an unconfirmed status and retains the last known start time.

## Local development

Use Node.js 24 or later. Install the pinned dependencies and initialise the local D1 database.

```sh
npm ci
npm test
npm run db:local
npm run dev
```

Open `/` or `/api/status` on the local development server to exercise the initial check. Request `/__scheduled?cron=*+*+*+*+*` to simulate a scheduled check and verify that `checkedAt` advances.

## Manual deployment with Wrangler

If you prefer the command line, clone the repository, run `npm ci` and sign in. Verify the target account before creating any resources.

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create koizumi-live
```

In your copy of `wrangler.jsonc`, set the existing `DB` binding's `database_name` and `database_id` to the values returned by Wrangler. Keep a single binding. Run `npm run deploy` for the first release and subsequent updates. Reuse the same database to preserve the last broadcast time. Keep credentials and local state out of Git.

## Usage

The schedule runs about 1,440 times per day and writes one status row per attempt. Each additional check writes the reservation and the result. Each visible visit of ten minutes normally uses around ten status requests. Static assets are served directly. Refreshes, unrelated account projects and other traffic also count towards the applicable limits. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

## Artwork and typography

The original studio illustration was generated using the built-in image tool and encoded as `public/studio.webp`. The site serves Noto Sans TC and Press Start 2P locally. Their respective licences accompany the font files in `public/fonts/`.

<details>
<summary>Illustration prompt</summary>

Use case: illustration-story. Create a beautiful full-bleed widescreen 16:9 landscape 2D PIXEL ART wallpaper for a Taiwanese Twitch streamer's personal stream status page. No typography or interface elements. This is a crafted modern 16-bit indie game illustration, crisp square pixel clusters with deliberate stepped edges, graphic silhouettes, clear expressive design, detailed set dressing and luminous colour.

Composition is crucial: LEFT 48 percent of the entire image must be very deep, mostly empty midnight indigo (#13132e) negative space for future text. Softly scatter a few tiny individual lilac and warm white pixel stars in that space and leave the centre-left especially dark. The entire action is on the RIGHT HALF, from 52% to 95% horizontally and 18% to 86% vertically.

Hero: one endearing fluffy round rust-orange RED PANDA streamer with white cheek markings, creamy triangular ear outlines, round little black eyes with sparkly highlights, tiny smiling mouth, dark chocolate paws, and a striped fluffy tail curling to its right. Facing 3/4 towards the left, happily wearing chunky dark violet gaming headphones with lavender trims, at a cosy wooden computer desk on a swivel chair. Make the panda very prominent, its ears around 26% from top, face at x76% y45%. In front, to its left at x57%, an angled purple CRT computer monitor seen from the REAR with a small peach paw print sticker and vents, its warm peach screen light on the panda's fur. A small dark desk microphone, cute pastel mechanical keyboard under paws, and a steaming peach mug on the desk. Behind it a panoramic, enchanting starry sky through a loft window, small warm pixel crescent moon high on right, scattered four point stars, a tiny shooting star and layered periwinkle clouds over a distant pixel cityscape with scattered glowing windows. Leafy hanging plants and a few glowing amber string lights frame the upper right edge. Fading into shadow below the desk, deep navy at the bottom. All props stay on the RIGHT.

Palette: deep blue indigo night, twilight purples and lavender midtones, magical cool blue and warm soft apricot orange lighting. High contrast carefully lit character. Nostalgic and comforting late night streaming mood. Full-bleed edge to edge. No panels, no words, no letters, no UI, no watermarks, no border, no framing device, no 3d, no smooth vector shapes.

</details>
