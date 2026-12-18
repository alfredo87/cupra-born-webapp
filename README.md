# CUPRA Born dashboard

![CUPRA Born dashboard showing battery charge, vehicle readings and the latest journey](docs/images/born-dashboard.webp)

A read-only dashboard for a CUPRA Born, built around **Vgate → OpenOBD on
an iPhone → Home Assistant → a Node.js webapp**. It runs in Docker and can
be served through YunoHost. The blue and teal interface is designed for
phones and desktop browsers.

The setup has been used with a 2022 CUPRA Born V3, 150 kW, 58 kWh and a
Vgate iCar Pro 2S. Other cars, adapters and software versions are unverified.
There is no dependency on VW Group Connect, the EU Data Act portal or TRONITY.

## What it displays

- Battery charge circle and the time the car reading was recorded.
- Battery temperature, HV voltage, odometer and 12 V control-module voltage.
- Latest journey distance, duration, average/maximum speed and charge change.
- Up to 60 timestamped points in the latest journey's battery graph.
- Experimental charger HV current, charging voltage, battery DC current and
  calculated charger DC power, with separate measurement times.

Old readings remain visible and are labelled. Charge change is in percentage
points. Missing readings show a dash. Charging measurements are experimental:
they have not yet been validated against the car during confirmed charging.
DC power uses voltage/current samples within five seconds of each other; it
is not wall-socket power. No time-to-finish or live charging state is inferred.

## 1. Set up Home Assistant

The `config/` files are **Home Assistant configuration**, not webapp secrets.
Skip installation of an existing working sensor block to avoid duplicates.

1. Copy `config/openobd_sensors.yaml` to HA's `/config/openobd_sensors.yaml`.
   Optionally also copy `openobd_dashboard.yaml` and `openobd_charging.yaml`.
2. Choose a long random webhook ID. Replace every
   `REPLACE_WITH_YOUR_EXISTING_WEBHOOK_ID` in your **HA copies** with that
   same ID. Keep the repository copies as placeholders.
3. The templates accept the OpenOBD vehicle names `Cupra Born` and
   `Cupra 2022`. Use one of these names in OpenOBD or edit the allowlists
   in the HA copies for your own car.
4. Add these fully left-aligned lines to HA's `configuration.yaml` as needed:

   ```yaml
   template openobd: !include openobd_sensors.yaml
   template openobd_dashboard: !include openobd_dashboard.yaml
   template openobd_charging: !include openobd_charging.yaml
   ```

5. Check configuration, then reload Template entities. If newly added entities
   do not appear, restart HA after the configuration check passes.
6. In OpenOBD's Home Assistant settings, set the webhook address to your HA
   base URL followed by `/api/webhook/YOUR_WEBHOOK_ID`. Enable **Live values**
   and **Trip summaries**; enable **Send all trip samples** for journey graphs.
   A native HA webhook does not require a bearer token; the URL is a secret.

The base entities are:

```text
sensor.born_openobd_charge
sensor.born_openobd_battery_temperature
sensor.born_openobd_hv_voltage
sensor.born_openobd_measured_at
binary_sensor.born_openobd_reading_recent
```

The templates accept `live`, `live_batch` and `trip` payloads and reject older
uploads. Empty parked trips do not replace the latest real journey. Raw trip
payloads are processed inside templates; only compact results are rendered
to avoid HA's template output limit. A Send Test message checks reception but
does not update the sensors. A saved trip can be resent from OpenOBD.

For extra sensors and entity names, see [dashboard setup](DASHBOARD-UPDATE.md)
and [charging setup](CHARGING-UPDATE.md).

## 2. Run the dashboard

Requires Docker Compose, or Node.js 22 or later for running without Docker.

```bash
git clone https://github.com/alfredo87/cupra-born-webapp.git
cd cupra-born-webapp
cp .env.example .env
chmod 600 .env
```

Edit `.env`: set `HA_URL` to your working HA address, including the port when
needed, and `HA_TOKEN` to a Home Assistant long-lived access token. Use an HA
account with access to the sensors. Administrative template access is not needed.
Do not commit `.env`, actual webhook IDs, diagnostic logs or vehicle exports.

```bash
docker compose up -d --build
curl -fsS http://127.0.0.1:8791/api/battery
```

Some installations require `sudo docker compose`. On YunoHost, configure an
authenticated reverse proxy to `http://127.0.0.1:8791` for the page and API.
The container port is bound to loopback. Outside a container:

```bash
node --env-file=.env server.mjs
```

Refreshes read HA state endpoints, at most once per minute. A failed refresh
retains the previous response and marks it stale. Measurement age is shown
separately. The webapp itself does not connect to Bluetooth or send commands
to the car. A successful HA poll does not mean the car is currently connected.

## Mobile uploads and parked-car behaviour

A local HA webhook works on home Wi-Fi. Mobile uploads require a connection
home, such as WireGuard; the same webhook URL can then be used. The supplied
HA triggers use `local_only: true`. Do not change this just to enable a VPN.

Diagnostic polling has triggered this Born's anti-theft alarm while parked.
OpenOBD's developer has worked on releasing the adapter after parking, and
quiet parked sessions have subsequently been observed. This is not a guarantee
for other cars or active polling during a locked charge. Disconnect OpenOBD
and unplug the adapter before locking if concerned; initial charging tests
should be unlocked and attended. Contact OpenOBD support for app behaviour.

## Development

```bash
node --check server.mjs
node --test tests/dashboard.test.mjs
```

Tests mock HA/API responses and exercise frontend rendering, missing sensors,
recording times, stale responses, journey graphs and charging sample alignment.
They do not establish compatibility with every car or OpenOBD version.

## Acknowledgements

Developed by Alfredo Vogel with assistance from **OpenAI's ChatGPT and Codex**
on dashboard design, implementation, Home Assistant configuration, testing and
troubleshooting. Alfredo carried out the vehicle tests and deployment.

**Thank you to Osman, the developer of OpenOBD**, for making this project
possible through the app's Home Assistant webhook support and trip-sample
exports, and for responding directly to real-car feedback. His work adding
Born charging-current/voltage readings and improving adapter release and
reconnection after parking has been central to testing this setup.

This dashboard is an independent companion project; OpenOBD is a separate app.
See [OpenOBD support](https://vs-57.github.io/openobd-legal/support.html).

Diagnostic references: [OBDb/Cupra-Born](https://github.com/OBDb/Cupra-Born)
and its contributors. OBDb vehicle signal definitions are licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The complete
OBDb definition files and private vehicle exports are not bundled here.

Thanks also to the Home Assistant, WireGuard, Node.js and YunoHost communities.
