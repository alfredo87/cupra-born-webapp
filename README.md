# CUPRA Born webapp

Read-only dashboard for a 2022 CUPRA Born V3, 150 kW, 58 kWh.
All readings come from Home Assistant: VW Group Connect's EU Data Act portal
sensors and a separate OpenOBD panel fed by the iPhone and Vgate adapter.
The backend makes no direct manufacturer-cloud requests.

## Configuration

Copy `.env.example` to `.env` and set `HA_URL` and `HA_TOKEN`.
Use your working Home Assistant LAN address and a long-lived access token.
Keep `.env` private with `chmod 600 .env`. Never commit credentials,
webhook IDs or diagnostic logs. This app only reads HA state endpoints;
an administrator token and the HA template endpoint are not required.

## Run on YunoHost

1. Clone this repository into `~/cupra-born-webapp` and configure `.env`.
2. Run `sudo docker compose up -d --build`.
3. Check `curl -fsS http://127.0.0.1:8791/api/battery`.
4. Use YunoHost Redirect as a reverse proxy to `http://127.0.0.1:8791`.
   Require YunoHost sign-in for both the dashboard and API.

The container's host port is bound to loopback. For local use, Node.js 22 or
later can run `node --env-file=.env server.mjs`.

## VW portal readings

The main gauge reads `sensor.garage_cupra_024092_battery_level`.
Range, odometer, charging state, cable, charge target and power read the
corresponding `garage_cupra_024092` entities. Missing values show a dash.
Charge time remaining is currently unavailable.
Battery time is labelled as the HA state-change time, not vehicle capture time.

The vehicle status panel reads locks, openings and parking lights. Unknown
means no usable value was supplied. Vehicle report time and HA receipt time
are shown separately and do not guarantee that every individual field is current.
Lock readings are historical observations, not assurances that the car is secure.

## OpenOBD readings

Required entities:

- `sensor.born_openobd_charge`
- `sensor.born_openobd_battery_temperature`
- `sensor.born_openobd_hv_voltage`
- `sensor.born_openobd_measured_at`
- `binary_sensor.born_openobd_reading_recent`

The numerical sensors need `measured_at` attributes matching the timestamp
sensor to the same second. This tolerates HA dropping fractional seconds.
Missing, invalid and mismatched readings show Unknown. Negative temperatures
are supported. Readings become old after five minutes and remain visible.
The iPhone must collect readings and be able to reach HA for new data to arrive.
This webapp does not operate Bluetooth or create the HA webhook.

OpenOBD is separate from the main VW gauge. If VW battery data is unavailable,
the OpenOBD panel can still display its valid readings, with the VW gauge empty.

## Refresh and failure handling

HA is polled on demand at most once per minute. Failed refreshes retain the last
response and mark it stale; this flag describes a refresh failure, not the age of
every car reading. OpenOBD measurement age and VW's stale-data indication are
shown separately. No car commands or charging-setting changes are sent.

See `OPENOBD-UPDATE.md` and `VEHICLE-STATUS-UPDATE.md` for installation and rollback.
