# ArchCanvas AI

Automatically generate and publish 24 original architecture and interior-design images every day to [@ArchCanvasAI](https://t.me/ArchCanvasAI).

## Content schedule

The Worker publishes one image at the start of each Tehran hour.

- Even Tehran hours (00:00, 02:00, ..., 22:00): interior design
- Odd Tehran hours (01:00, 03:00, ..., 23:00): architecture
- Daily total: 12 interior-design images and 12 architecture images
- Time zone: `Asia/Tehran`
- Cloudflare Cron expression: `30 * * * *`

Cloudflare Cron uses UTC. Minute 30 UTC corresponds to the start of each hour in Tehran (UTC+03:30). The Worker independently checks the local time using the IANA time-zone identifier.

## Generation pipeline

1. Cloudflare Cron invokes the Worker hourly.
2. The Worker chooses the content category based on Tehran's local hour.
3. Workers AI's GLM-4.7-Flash creates an original title and detailed visual prompt.
4. FLUX.2 Klein 4B generates a 1024 × 1024 image.
5. The Worker publishes the image and prompt as a Telegram photo post.

### Models

- Text: `@cf/zai-org/glm-4.7-flash`
- Image: `@cf/black-forest-labs/flux-2-klein-4b`

## Telegram setup

- Add [@channelContentMakerbot](https://t.me/channelContentMakerbot) as an administrator of [@ArchCanvasAI](https://t.me/ArchCanvasAI).
- Grant **Post Messages** permission.
- Add the same BotFather token used by AI Daily Canvas as a separate Cloudflare Worker secret named `TELEGRAM_BOT_TOKEN`. Cloudflare does not reveal an existing Worker secret's value, so enter the token in this Worker separately.
- Never commit the token to GitHub or paste it into source code.

## Cloudflare setup

Create a Worker named `archcanvas-ai-bot` with a Workers AI binding named `AI`.

Under **Settings → Variables and Secrets**, add:

| Name | Type | Value |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Secret | Same token as the existing Telegram bot |
| `ADMIN_SECRET` | Secret | A strong random value for protected manual tests |

The `ADMIN_SECRET` is optional for scheduled posting but required by the manual `POST /run` endpoint.

## Endpoints

- `GET /health`: non-sensitive configuration and secret-presence status
- `POST /run`: generate and publish one image; requires `Authorization: Bearer <ADMIN_SECRET>`

## Deploy

This project uses Cloudflare's `cf` CLI configuration format:

```sh
npm install --global cf
cf auth login
npm install
cf deploy
```

No database or object storage is required. The image is sent directly to Telegram.

## Cost notes

Cloudflare Workers AI currently provides a 10,000-Neuron daily free allocation on the Workers Free plan. At approximately 104.2 Neurons per 1024 × 1024 FLUX.2 Klein 4B image, this channel's 24 images use about 2,500.8 Neurons per day, before text generation. Together with the 24-image AI Daily Canvas channel, expected image generation usage is about 5,001.6 Neurons per day before text generation, assuming both use the same account. Actual usage and pricing can change, and other account AI use also counts. Monitor the Cloudflare dashboard; this is not a guaranteed zero-cost allowance.

## Content direction

Interior design prompts focus on coherent, plausible spaces, realistic materials, furniture, lighting, and editorial interior photography. Architecture prompts focus on credible building forms, facades, structure, materials, site context, daylight, and professional architectural visualization.

Prompts should avoid text, watermarks, signatures, logos, real people's likenesses, copyrighted characters, and unsafe or graphic content. Generated images should still be reviewed for accuracy and rights concerns.
