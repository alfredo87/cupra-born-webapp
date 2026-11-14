# CUPRA Born web app

A read-only dashboard for a 2022 CUPRA Born V3. It shows the last battery percentage reported by TRONITY and when TRONITY recorded it. Range, odometer, charging status, plug status, charging power and remaining time appear when supplied by TRONITY. A dash means the API did not provide the reading. The backend caches responses for one minute. A failed refresh retains the previous reading with a status message.

## Run on YunoHost

1. Clone the GitHub repository on the server into a new directory. For a private repository, use a GitHub deploy key with read access or transfer the checkout over SSH.
2. From that directory, run `umask 077` and `cp -n .env.example .env`. Edit `.env` with the Client ID and Client Secret from TRONITY Extension. The extension should have exactly one assigned vehicle. Check `chmod 600 .env`.
3. Run `docker compose up -d --build` and verify with `curl -fsS http://127.0.0.1:8791/api/battery`.
4. Add a dedicated domain such as `cupra.liquorstane.eu` to YunoHost and configure DNS and HTTPS. Install the YunoHost **Redirect** app in reverse proxy mode at the domain root, pointing to `http://127.0.0.1:8791`. Remove **Visitors** from the app permission and grant access to the intended YunoHost users.
5. In a private Safari window, verify that both the dashboard and `/api/battery` require YunoHost sign-in. Sign in and compare the displayed charge and report time with TRONITY.

The host port is bound to loopback. The YunoHost proxy provides authentication for the dashboard and its API. Keep the server's `.env` private.

## Charging settings

Use E-Manager in My CUPRA or the car's infotainment system to manage the charging target and charging routines. The dashboard uses the TRONITY read API. TRONITY documents start and stop commands, but support and write permission for this Born have yet to be verified. Its published API does not document setting a charge target or editing CUPRA departure schedules.

## Run locally

With Node.js 22 or later and the configured `.env`, run `node --env-file=.env server.mjs` and open `http://127.0.0.1:8791`.

## Use the Home Assistant battery sensor

On YunoHost, add `HA_URL` and `HA_TOKEN` to the existing private `.env`.
Use the same Home Assistant LAN URL as Aerona and a Home Assistant access token.
The app reads the Born battery, range, odometer, display name, charging status, cable status, charging power and time remaining entities. Home Assistant's
last reported time may differ from the vehicle's report time.
Direct TRONITY remains available when its credentials are configured and the
Home Assistant sensor cannot be read. The direct source also exposes the
additional telemetry it returns. Rebuild with `sudo docker compose up -d --build`.

The displayed report time comes from a fixed, read-only Home Assistant template rendered via `/api/template`. The endpoint requires an administrator token. If unavailable, the dashboard still shows battery and telemetry with the report time marked unavailable.
