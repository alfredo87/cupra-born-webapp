import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const base = 'https://api.tronity.tech';
const nonnegative = (value) => Number.isFinite(value) && value >= 0 ? value : null;
const vehiclePhoto = readFileSync(new URL('./public/cupra-born.webp', import.meta.url));
const page = readFileSync(new URL('./public/index.html', import.meta.url));

const bornBatteryEntity = 'sensor.garage_born_tronity_born_level';

export function createDashboard({ clientId, clientSecret, haUrl, haToken, request = fetch, now = Date.now }) {
  const haConfigured = Boolean(haUrl && haToken);
  const tronityConfigured = Boolean(clientId && clientSecret);
  let token;
  let tokenExpires = 0;
  let reading;
  let checked = -Infinity;
  let pending;

  async function fetchResponse(path, options = {}, origin = base) {
    const response = await request(origin + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`${path.split('/').at(-1)}: HTTP ${response.status}`);
    return response;
  }

  async function json(path, options, origin) {
    return (await fetchResponse(path, options, origin)).json();
  }

  async function readHomeAssistantReportTime(origin, authorization) {
    const response = await fetchResponse('/api/template', {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template: `{{ states.${bornBatteryEntity}.last_reported.isoformat() }}`,
      }),
    }, origin);
    return (await response.text()).trim();
  }

  async function authorize() {
    const auth = await json('/oauth/authentication', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'app', client_id: clientId, client_secret: clientSecret }),
    });
    if (!auth.access_token) throw new Error('TRONITY did not issue a token');
    token = auth.access_token;
    tokenExpires = now() + Math.max(0, (Number(auth.expires_in) || 300) - 30) * 1000;
  }

  async function readHomeAssistant() {
    const origin = haUrl.replace(/\/+$/, '');
    const authorization = `Bearer ${haToken}`;
    const readEntity = (entityId) => json(`/api/states/${entityId}`, {
      headers: { Authorization: authorization },
    }, origin);

    const obdResultsPromise = Promise.allSettled([
      'sensor.born_openobd_charge',
      'sensor.born_openobd_battery_temperature',
      'sensor.born_openobd_hv_voltage',
      'sensor.born_openobd_measured_at',
      'binary_sensor.born_openobd_reading_recent',
    ].map(readEntity));
    const [batteryResult, range, odometer, displayName, chargingBinary, pluggedBinary,
      remaining, power, chargingSensor, pluggedSensor, reportTime,
      vwBattery, vwRange, vwOdometer, vwCharging, vwCable, vwPower, vwTarget, ...vehicleResults] = await Promise.allSettled([
      readEntity(bornBatteryEntity),
      readEntity('sensor.garage_born_tronity_born_range'),
      readEntity('sensor.garage_born_tronity_born_odometer'),
      readEntity('sensor.garage_born_tronity_display_name'),
      readEntity('binary_sensor.garage_born_tronity_born_charging_binary'),
      readEntity('binary_sensor.garage_born_tronity_born_plugged_binary'),
      readEntity('sensor.garage_born_tronity_born_chargeremainingtime'),
      readEntity('sensor.garage_born_tronity_born_chargerpower'),
      readEntity('sensor.garage_born_tronity_born_charging'),
      readEntity('sensor.garage_born_tronity_born_plugged'),
      readHomeAssistantReportTime(origin, authorization),
      readEntity('sensor.garage_cupra_024092_battery_level'),
      readEntity('sensor.garage_cupra_024092_electric_range'),
      readEntity('sensor.garage_cupra_024092_odometer'),
      readEntity('sensor.garage_cupra_024092_charging_status'),
      readEntity('binary_sensor.garage_cupra_024092_charging_cable_connected'),
      readEntity('sensor.garage_cupra_024092_charging_power'),
      readEntity('sensor.garage_cupra_024092_charge_target'),
      ...[
        'binary_sensor.garage_cupra_024092_doors_locked',
        'binary_sensor.garage_cupra_024092_doors_open',
        'binary_sensor.garage_cupra_024092_windows_open',
        'binary_sensor.garage_cupra_024092_hood_open',
        'binary_sensor.garage_cupra_024092_trunk_open',
        'binary_sensor.garage_cupra_024092_parking_light',
        'binary_sensor.garage_cupra_024092_parking_light_left',
        'binary_sensor.garage_cupra_024092_parking_light_right',
        'sensor.garage_cupra_024092_vehicle_last_reported',
        'sensor.garage_cupra_024092_last_snapshot_received',
        'binary_sensor.garage_cupra_024092_data_stale',
      ].map(readEntity),
    ]);

    function readingIn(result, factors) {
      const state = result?.value?.state;
      const value = typeof state === 'string' && state.trim() ? nonnegative(Number(state)) : null;
      const factor = factors.get(result?.value?.attributes?.unit_of_measurement);
      return value !== null && factor !== undefined ? value * factor : null;
    }

    function textState(result) {
      const state = result?.value?.state;
      const text = typeof state === 'string' ? state.trim() : '';
      return text && !['unknown', 'unavailable', 'none', 'null'].includes(text.toLowerCase()) ? text : null;
    }

    const keys = ['doorsLocked', 'doorsOpen', 'windowsOpen', 'bonnetOpen', 'bootOpen',
      'parkingLights', 'parkingLightLeft', 'parkingLightRight'];
    const vehicleStatus = Object.fromEntries(keys.map((key, index) => {
      const state = textState(vehicleResults[index]);
      return [key, state === 'on' ? true : state === 'off' ? false : null];
    }));
    const validTime = (result) => {
      const value = textState(result);
      const time = value ? new Date(value) : null;
      return time && Number.isFinite(time.getTime()) ? time.toISOString() : null;
    };
    vehicleStatus.reportedAt = validTime(vehicleResults[8]);
    vehicleStatus.receivedAt = validTime(vehicleResults[9]);
    const staleState = textState(vehicleResults[10]);
    vehicleStatus.stale = staleState === 'on' ? true : staleState === 'off' ? false : null;

    const obdResults = await obdResultsPromise;
    const measuredAt = validTime(obdResults[3]);
    const measurementTime = measuredAt ? Date.parse(measuredAt) : NaN;
    const age = now() - measurementTime;
    const obdValue = (index, units, minimum, maximum) => {
      const entity = obdResults[index]?.value;
      const value = textState(obdResults[index]);
      const numeric = value === null ? NaN : Number(value);
      const fieldTime = Date.parse(entity?.attributes?.measured_at ?? '');
      return Number.isFinite(numeric) && numeric >= minimum && numeric <= maximum &&
        units.includes(entity?.attributes?.unit_of_measurement) &&
        Number.isFinite(measurementTime) &&
        Math.floor(fieldTime / 1000) === Math.floor(measurementTime / 1000) ? numeric : null;
    };
    const openObd = {
      charge: obdValue(0, ['%'], 0, 100),
      batteryTemperatureC: obdValue(1, ['°C', '℃'], -50, 100),
      hvVoltage: obdValue(2, ['V'], 100, 600),
      measuredAt,
      recent: Number.isFinite(age) && age >= 0 && age < 300000 &&
        textState(obdResults[4]) !== 'off',
    };

    const chargingState = textState(chargingSensor);
    const chargingFlag = textState(chargingBinary);
    const cableStates = [textState(vwCable), textState(pluggedBinary), textState(pluggedSensor)].map(state => state?.toLowerCase());
    const cableConnected = ['on', 'true', 'yes', 'connected', 'plugged'];
    const cableDisconnected = ['off', 'false', 'no', 'disconnected', 'unplugged'];
    const cableState = cableStates.find(state => cableConnected.includes(state) || cableDisconnected.includes(state));
    const plugged = cableConnected.includes(cableState) ? true : cableDisconnected.includes(cableState) ? false : null;
    const distanceUnits = new Map([['km', 1], ['mi', 1.609344]]);
    const percent = new Map([['%', 1]]);
    const powerUnits = new Map([['kW', 1], ['W', 0.001]]);
    const vwLevel = readingIn(vwBattery, percent);
    const useVw = vwLevel !== null && vwLevel <= 100;
    const data = (useVw ? vwBattery : batteryResult).value ?? {};
    const rawBattery = useVw ? vwLevel : Number(textState(batteryResult) ?? NaN);
    const battery = Number.isFinite(rawBattery) && rawBattery >= 0 && rawBattery <= 100 ? rawBattery : null;
    const vwChargeTarget = readingIn(vwTarget, percent);
    if (battery === null && ![openObd.charge, openObd.batteryTemperatureC, openObd.hvVoltage].some(Number.isFinite)) {
      throw new Error('Home Assistant battery sensor unavailable');
    }
    const updated = new Date(data.last_updated);
    const reported = new Date((useVw ? data.last_changed : reportTime.value) ?? '');
    if (reportTime.status === 'rejected') {
      console.error('Home Assistant live report time unavailable:', reportTime.reason.message);
    }
    return {
      battery,
      source: 'home-assistant',
      batteryProvider: battery === null ? null : useVw ? 'vw-group-connect' : 'tronity',
      openObd,
      vehicleStatus,
      chargeTarget: vwChargeTarget !== null && vwChargeTarget <= 100 ? vwChargeTarget : null,
      rangeKm: readingIn(vwRange, distanceUnits) ?? readingIn(range, distanceUnits),
      odometerKm: readingIn(vwOdometer, distanceUnits) ?? readingIn(odometer, distanceUnits),
      displayName: textState(displayName),
      charging: textState(vwCharging)?.toLowerCase() ??
        (chargingFlag === 'on' ? 'Charging' : chargingFlag === 'off' ? 'Not charging' : chargingState),
      plugged,
      chargerPowerKw: readingIn(vwPower, powerUnits) ?? readingIn(power, powerUnits),
      chargeRemainingSeconds: readingIn(remaining, new Map([['s', 1], ['min', 60], ['h', 3600]])),
      reportedAt: Number.isFinite(reported.getTime()) ? reported.toISOString() : null,
      updatedAt: data.last_updated && Number.isFinite(updated.getTime()) ? updated.toISOString() : null,
      stale: false,
    };
  }

  async function refresh() {
    checked = now();
    if (haConfigured) {
      try {
        reading = await readHomeAssistant();
        return;
      } catch (error) {
        console.error('Home Assistant refresh failed:', error.message);
      }
    }
    if (!tronityConfigured) {
      if (reading) reading = { ...reading, stale: true };
      return;
    }
    try {
      if (!token || now() >= tokenExpires) await authorize();
      const options = { headers: { Authorization: `Bearer ${token}` } };
      const payload = await json('/v1/vehicles', options);
      const vehicles = Array.isArray(payload) ? payload : payload.data;
      if (vehicles?.length !== 1 || vehicles[0]?.id == null || Number(payload.total) > 1) {
        throw new Error('The TRONITY Extension must have exactly one assigned vehicle');
      }
      const id = encodeURIComponent(vehicles[0].id);
      const data = await json(`/v1/vehicles/${id}/bulk`, options);
      if (!Number.isFinite(data.level) || data.level < 0 || data.level > 100) {
        throw new Error('TRONITY returned no valid battery percentage');
      }
      const timestamp = Number(data.timestamp);
      const milliseconds = timestamp < 1e11 ? timestamp * 1000 : timestamp;
      const reported = new Date(milliseconds);
      reading = {
        battery: data.level,
        source: 'tronity',
        rangeKm: nonnegative(data.range),
        odometerKm: nonnegative(data.odometer),
        charging: typeof data.charging === 'string' && data.charging.trim() ? data.charging.trim() : null,
        plugged: typeof data.plugged === 'boolean' ? data.plugged : null,
        chargerPowerKw: nonnegative(data.chargerPower),
        chargeRemainingSeconds: nonnegative(data.chargeRemainingTime),
        reportedAt: timestamp > 0 && Number.isFinite(reported.getTime()) ? reported.toISOString() : null,
        stale: false,
      };
    } catch (error) {
      token = undefined;
      console.error('TRONITY refresh failed:', error.message);
      if (reading) reading = { ...reading, stale: true };
    }
  }

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET' }).end();
    } else if (req.url === '/api/battery') {
      if (!pending && now() - checked >= 60000) {
        pending = refresh().finally(() => { pending = undefined; });
      }
      await pending;
      res.writeHead(reading ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reading ?? { error: 'Battery reading unavailable. Try again in a minute.' }));
    } else if (req.url === '/cupra-born.webp') {
      res.writeHead(200, { 'Content-Type': 'image/webp' }).end(vehiclePhoto);
    } else if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    } else {
      res.writeHead(404).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const clientId = process.env.TRONITY_CLIENT_ID?.trim();
  const clientSecret = process.env.TRONITY_CLIENT_SECRET?.trim();
  const haUrl = process.env.HA_URL?.trim();
  const haToken = process.env.HA_TOKEN?.trim();
  if (Boolean(haUrl) !== Boolean(haToken)) throw new Error('Set both HA_URL and HA_TOKEN');
  if (!(haUrl && haToken) && !(clientId && clientSecret)) {
    throw new Error('Configure Home Assistant or TRONITY credentials');
  }
  createDashboard({ clientId, clientSecret, haUrl, haToken }).listen(8791, process.env.LISTEN_HOST || '127.0.0.1');
}
