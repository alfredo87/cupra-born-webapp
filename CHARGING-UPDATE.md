# Experimental Born charging measurements

Three new OpenOBD values supplied by Osman are shown as blue/teal dashboard cards:

| OpenOBD key | HA entity | Unit |
| --- | --- | --- |
| auto-meb-obcCurrent-744103D | sensor.born_openobd_charger_hv_current | A |
| auto-meb-chargeVoltage-17FC007B1E39 | sensor.born_openobd_charging_voltage | V |
| auto-meb-dcCurrent-17FC007B1E3E | sensor.born_openobd_battery_dc_current | A |

Each sensor keeps its own recording time. The readings are experimental and
have not yet been validated on this car. Battery current retains its signed
value; the charging/discharging sign convention is not assumed.

A fourth card calculates charger DC power as charger HV current × charging
voltage / 1000, only when their timestamps are within five seconds. It is an
experimental DC-side estimate, not wall-socket power. Historical measurements
remain visible with their dates; the panel does not assert charging is active.
Missing/invalid readings show dashes. A zero is a real zero reading.
No time-to-finish estimate or AC/DC charging-state flag is inferred.

## Home Assistant

1. Copy `config/openobd_charging.yaml` into HA as `/config/openobd_charging.yaml`.
2. Replace all three webhook placeholders in the HA copy with your existing ID.
   Keep your working `openobd_sensors.yaml` and `openobd_dashboard.yaml` files.
3. Add a fully left-aligned line to `/config/configuration.yaml`:

   ```yaml
   template openobd_charging: !include openobd_charging.yaml
   ```

4. Check configuration, then reload Template entities. If the new entities
   do not appear, restart after a successful configuration check.
5. Close OpenOBD completely and reopen it twice to get Osman's app update.
   New readings will arrive when OpenOBD successfully reads and sends them.
   Older trips without these keys cannot populate these sensors.

Supports live, live_batch and trip messages. Large trips are processed inside
whitespace-trimmed templates, returning only one value/time per sensor.
Older uploads cannot replace newer readings. Range validation accepts charger
current 0–1000 A, charging voltage 0–1000 V and battery current −2000–2000 A;
these are broad sanity limits, not an assertion of this car's capabilities.
Live messages must carry the stated A/V units.

## Publish and deploy

On Manjaro:

```bash
cd /home/fred/Documents/Codex/2026-11-11/new-chat-3/born-github-publish
node --test tests/dashboard.test.mjs
git add server.mjs public/index.html README.md CHARGING-UPDATE.md config/openobd_charging.yaml tests/dashboard.test.mjs
git commit -m "Add experimental OpenOBD charging measurements"
git push origin main
scp -P 1606 server.mjs README.md vanitarium@liquorstane.eu:~/cupra-born-webapp/
scp -P 1606 public/index.html vanitarium@liquorstane.eu:~/cupra-born-webapp/public/
```

On YunoHost:

```bash
cd ~/cupra-born-webapp
sudo docker compose up -d --build
curl -fsS http://127.0.0.1:8791/api/battery
```

The webapp still works before the new HA sensors are installed; charging
cards show awaiting-data states. `.env` and the Docker configuration do not change.

## Testing on the car

The alarm has recurred during parked diagnostic activity. Follow Osman's
advice: do not keep OpenOBD actively polling during a locked charge. Begin
with an unlocked, attended test only when ready; disconnect before locking.
Compare against the car display and report implausible values to Osman.
Adding these sensors does not itself cause any requests to the car.
