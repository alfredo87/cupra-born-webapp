# CUPRA Born web app

A read-only dashboard for a 2022 CUPRA Born V3. It reads Home Assistant, preferring VW Group Connect for battery readings, with TRONITY fallbacks when configured. It displays the recorded report time with its source-specific label. Range, odometer, charging status, plug status, charging power and remaining time appear when supplied by TRONITY. A dash means the API did not provide the reading. The backend caches responses for one minute. A failed refresh retains the previous reading with a status message.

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

## OpenOBD and vehicle status

The dashboard has a separate OpenOBD panel for charge, HV battery temperature,
HV voltage and measurement time. It reads these Home Assistant entities:

- `sensor.born_openobd_charge`
- `sensor.born_openobd_battery_temperature`
- `sensor.born_openobd_hv_voltage`
- `sensor.born_openobd_measured_at`
- `binary_sensor.born_openobd_reading_recent`

The numerical sensors must include a `measured_at` attribute. Their measurement
time must match the timestamp sensor to the same second: Home Assistant can drop
fractional seconds from timestamp sensor states. Missing, invalid or mismatched
readings show Unknown. Negative battery temperatures are supported. Readings
become old after five minutes; this does not erase the last known values.
OpenOBD does not replace the main VW/TRONITY battery gauge.

OpenOBD sends readings from the iPhone to an HA webhook when the phone can reach
HA. This webapp only reads HA; it does not create the webhook or collect Bluetooth
readings itself. Do not commit webhook IDs, HA tokens or diagnostic logs.

A vehicle-status panel reads VW Group Connect lock, opening and parking-light
entities. Unknown is shown for unsupported/unavailable values. Vehicle report and
HA receipt times are separate; neither guarantees that every field is current.
These readings are historical observations, not assurances that the car is secure.

See `OPENOBD-UPDATE.md` and `VEHICLE-STATUS-UPDATE.md` for deployment and rollback.
