# OpenOBD dashboard update

The blue and teal dashboard keeps the battery circle and adds temperature,
HV voltage, odometer and 12 V control-module voltage cards. The latest real
journey shows distance, duration, speed, charge change and a charge graph.
All values come from OpenOBD. No VW portal entities are requested.

## Add the extra Home Assistant sensors

Keep `/config/openobd_sensors.yaml` and its existing configuration include.
This new file adds sensors; it does not replace your working battery sensors.

1. Copy `config/openobd_dashboard.yaml` to `/config/openobd_dashboard.yaml`
   using Home Assistant's File editor.
2. In that copy only, replace **all three** occurrences of
   `REPLACE_WITH_YOUR_EXISTING_WEBHOOK_ID` with the same webhook ID used in
   your existing `/config/openobd_sensors.yaml`. Keep this ID private.
3. Add this separate, fully left-aligned line to `/config/configuration.yaml`:

   ```yaml
   template openobd_dashboard: !include openobd_dashboard.yaml
   ```

4. Check configuration, then reload Template entities. If the new sensors do
   not appear, restart HA after the configuration check passes.
5. In OpenOBD enable Trip summaries and Send all trip samples, open the latest
   real trip, and press Send again.
6. Check `sensor.born_openobd_odometer`,
   `sensor.born_openobd_auxiliary_voltage`, and
   `sensor.born_openobd_latest_trip` in Developer Tools > States.

All three webhook triggers must use the same methods and local-only setting
as the existing webhook. The supplied file uses POST/PUT and local_only true,
matching your current setup and the WireGuard path.

Older uploads cannot replace newer readings. Empty zero-distance trips do
not replace the last real journey. Trip attributes store at most 60 charge
points to keep template output and HA history small. Full raw trips are never
rendered into template variables. Generic coolant/engine data is excluded.

Odometer trip samples use kilometres; live readings use their explicit km/mi
unit. The auxiliary voltage uses `controlVoltage`, measured at the control
module; it is not a battery health diagnosis. Charge change is the difference
between the first and last supplied charge samples, in percentage points,
and may cover only part of a journey. A negative value is shown as a gain.

## Publish and deploy

On Manjaro, from the repository:

```bash
git add server.mjs public/index.html README.md DASHBOARD-UPDATE.md config/openobd_dashboard.yaml
git commit -m "Add OpenOBD dashboard cards and journey summary"
git push origin main
scp -P YOUR_SSH_PORT server.mjs README.md YOUR_USER@YOUR_SERVER:~/cupra-born-webapp/
scp -P YOUR_SSH_PORT public/index.html YOUR_USER@YOUR_SERVER:~/cupra-born-webapp/public/
```

On YunoHost:

```bash
cd ~/cupra-born-webapp
sudo docker compose up -d --build
curl -fsS http://127.0.0.1:8791/api/battery
```

The existing battery, temperature and HV voltage continue to work before the
extra HA configuration is installed. Other cards show an awaiting-data state.
The frontend converts kilometres to miles and km/h to mph. Each standalone
reading shows its own measurement time, separate from the latest journey.
