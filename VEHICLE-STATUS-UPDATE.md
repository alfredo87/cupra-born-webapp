# Vehicle status update

Reads existing VW Group Connect entities through the configured HA_URL and HA_TOKEN.
Adds door locks, doors/windows/bonnet/boot, parking lights and left/right parking lights.
Only on/off binary states are mapped. Missing, unavailable, unknown or failed reads display Unknown.
Vehicle last reported and HA snapshot receipt times are shown separately. They do not date every field.
This update does not send car commands or change HA entities.

Install on YunoHost in ~/cupra-born-webapp:

1. Back up server.mjs and public/index.html outside the project directory.
2. Extract this ZIP in the project directory, replacing those two files. Keep .env unchanged.
3. Run: sudo docker compose up -d --build
4. Check: curl -fsS http://127.0.0.1:8791/api/battery
5. Refresh the dashboard. The API now includes vehicleStatus.

Rollback: restore the two saved files and rebuild using the same command.
Validation: Node syntax checks and a mock HA API check covering the supplied 66% battery,
unlocked doors, parking lights on, missing openings and distinct report/receipt times.
Not yet deployed or checked against the live HA server.
