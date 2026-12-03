# OpenOBD dashboard update

Adds a separate OpenOBD panel with charge, HV battery temperature, HV voltage and measurement time.
Uses the existing HA_URL and HA_TOKEN; no new credentials are needed.
The VW/TRONITY main battery gauge and vehicle status panel are retained.
Unknown/missing OpenOBD entities show Unknown. No numerical defaults or coolant readings are used.
OpenOBD values are accepted only with matching per-sensor measured_at and measured-at entity timestamps.
The panel marks readings old after five minutes; the browser updates this label every 15 seconds.
HA data refresh remains once per minute. HA's reading-recent flag can also mark readings old.
The panel shows last measurements, not continuous monitoring while the phone is disconnected.
OpenOBD-only readings can display even if neither VW nor TRONITY battery is available.

Required HA entities:
- sensor.born_openobd_charge (%)
- sensor.born_openobd_battery_temperature (degrees C)
- sensor.born_openobd_hv_voltage (V)
- sensor.born_openobd_measured_at (timestamp)
- binary_sensor.born_openobd_reading_recent

Install on YunoHost:
1. Back up server.mjs and public/index.html outside the project directory.
2. Extract this archive into ~/cupra-born-webapp, replacing those files. Keep .env unchanged.
3. From ~/cupra-born-webapp: sudo docker compose up -d --build
4. Check: curl -fsS http://127.0.0.1:8791/api/battery
5. The API should include openObd. Reload the dashboard.

Rollback: restore the two files from backup and rebuild.
Validation: Node syntax and mocked HA/API/frontend checks cover supplied readings, missing sensors,
negative temperatures, differing measurement timestamps, five-minute expiry, failures and OBD-only mode.
Not yet deployed to the live server or pushed to GitHub.
