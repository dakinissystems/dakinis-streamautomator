# Railway — StreamAutomator API / scheduler / worker

Root directory for all three services: `apps/api`.

| Servicio Railway | Config file (Settings → Config-as-code) | Pre-deploy | Start | Healthcheck |
|------------------|------------------------------------------|------------|-------|-------------|
| **API** (público) | `railway.json` (default) | `npm run migrate` | `npm start` | `/api/health` |
| **scheduler** | `railway.scheduler.json` | *(ninguno)* | `npm run start:scheduler` | *(ninguno)* |
| **worker** | `railway.worker.json` | *(ninguno)* | `npm run start:worker` | *(ninguno)* |
| **cron reindex** | `railway.cron.json` | — | `search:reindex` | — |

## Por qué el scheduler no debe usar `railway.json`

`railway.json` corre **`npm run migrate`** y arranca el **API** con healthcheck HTTP. El scheduler no es un HTTP server de producto: si hereda ese config, el pre-deploy falla o arranca el proceso equivocado.

Migraciones: **solo el servicio API**.

## Variables

- `DATABASE_URL` + SSL (producción) en API, scheduler y worker.
- `NODE_AUTH_TOKEN` / GitHub Packages en el build (ver `Dockerfile` / `.npmrc`).
