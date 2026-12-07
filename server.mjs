import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const vehiclePhoto = readFileSync(new URL('./public/cupra-born.webp', import.meta.url));
const page = readFileSync(new URL('./public/index.html', import.meta.url));

export function createDashboard({ haUrl, haToken, request = fetch, now = Date.now }) {
  if (!haUrl || !haToken) throw new Error('Set both HA_URL and HA_TOKEN');
  let reading;
  let checked = -Infinity;
  let pending;

  async function fetchResponse(path, options = {}, origin) {
    const response = await request(origin + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`${path.split('/').at(-1)}: HTTP ${response.status}`);
    return response;
  }

  async function json(path, options, origin) {
    return (await fetchResponse(path, options, origin)).json();
  }

  async function readHomeAssistant() {
    const origin = haUrl.replace(/\/+$/, '');
    const authorization = `Bearer ${haToken}`;
    const readEntity = (entityId) => json(`/api/states/${entityId}`, {
      headers: { Authorization: authorization },
    }, origin);

    const obdResults = await Promise.allSettled([
      'sensor.born_openobd_charge',
      'sensor.born_openobd_battery_temperature',
      'sensor.born_openobd_hv_voltage',
      'sensor.born_openobd_measured_at',
      'binary_sensor.born_openobd_reading_recent',
      'sensor.born_openobd_odometer',
      'sensor.born_openobd_auxiliary_voltage',
      'sensor.born_openobd_latest_trip',
      'sensor.born_openobd_charger_hv_current',
      'sensor.born_openobd_charging_voltage',
      'sensor.born_openobd_battery_dc_current',
    ].map(readEntity));
    function textState(result) {
      const state = result?.value?.state;
      const text = typeof state === 'string' ? state.trim() : '';
      return text && !['unknown', 'unavailable', 'none', 'null'].includes(text.toLowerCase()) ? text : null;
    }

    const validTime = (result) => {
      const value = textState(result);
      const time = value ? new Date(value) : null;
      return time && Number.isFinite(time.getTime()) ? time.toISOString() : null;
    };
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

    const optionalNumber = (value, minimum, maximum) => {
      if (typeof value !== 'number' && typeof value !== 'string') return null;
      if (typeof value === 'string' && !value.trim()) return null;
      const n = Number(value);
      return Number.isFinite(n) && n >= minimum && n <= maximum ? n : null;
    };
    const recordedField = (index, unit, minimum, maximum) => {
      const entity = obdResults[index]?.value;
      const time = Date.parse(entity?.attributes?.measured_at ?? '');
      const value = entity?.attributes?.unit_of_measurement === unit
        ? optionalNumber(textState(obdResults[index]), minimum, maximum) : null;
      return value !== null && Number.isFinite(time) && time <= now() + 60000
        ? { value, measuredAt: new Date(time).toISOString() } : null;
    };
    const tripEntity = obdResults[7]?.value;
    const tripEnd = validTime(obdResults[7]);
    const attrs = tripEntity?.attributes ?? {};
    const start = Date.parse(attrs.started_at ?? '');
    const end = tripEnd ? Date.parse(tripEnd) : NaN;
    const distanceKm = optionalNumber(attrs.distance_km, 0.001, 100000);
    const durationSeconds = optionalNumber(attrs.duration_s, 1, 604800);
    let latestTrip = null;
    if (distanceKm !== null && durationSeconds !== null && Number.isFinite(start) &&
        Number.isFinite(end) && start <= end && end <= now() + 60000) {
      const series = (Array.isArray(attrs.charge_series) ? attrs.charge_series : [])
        .filter(p => Array.isArray(p) && p.length === 2 &&
          typeof p[0] === 'number' && p[0] >= start / 1000 && p[0] <= end / 1000 &&
          typeof p[1] === 'number' && Number.isFinite(p[1]) && p[1] >= 0 && p[1] <= 100)
        .sort((a, b) => a[0] - b[0]);
      const compact = series.length <= 60 ? series : Array.from({ length: 60 },
        (_, i) => series[Math.round(i * (series.length - 1) / 59)]);
      latestTrip = {
        startedAt: new Date(start).toISOString(), endedAt: tripEnd,
        distanceKm, durationSeconds,
        averageSpeedKmh: optionalNumber(attrs.avg_speed_kmh, 0, 400),
        maximumSpeedKmh: optionalNumber(attrs.max_speed_kmh, 0, 400),
        chargeUsedPercentagePoints: series.length >= 2
          ? Math.round((series[0][1] - series.at(-1)[1]) * 1000) / 1000 : null,
        chargeSeries: compact,
      };
    }
    const dashboard = {
      odometer: recordedField(5, 'km', 0, 10000000),
      auxiliaryVoltage: recordedField(6, 'V', 0, 30),
      latestTrip,
    };

    const chargerHvCurrent = recordedField(8, 'A', 0, 1000);
    const chargingVoltage = recordedField(9, 'V', 0, 1000);
    const batteryDcCurrent = recordedField(10, 'A', -2000, 2000);
    const synchronized = chargerHvCurrent && chargingVoltage &&
      Math.abs(Date.parse(chargerHvCurrent.measuredAt) - Date.parse(chargingVoltage.measuredAt)) <= 5000;
    const charging = {
      experimental: true,
      chargerHvCurrent, chargingVoltage, batteryDcCurrent,
      chargerDcPower: synchronized ? {
        value: chargerHvCurrent.value * chargingVoltage.value / 1000,
        measuredAt: new Date(Math.max(Date.parse(chargerHvCurrent.measuredAt),
          Date.parse(chargingVoltage.measuredAt))).toISOString(),
      } : null,
    };

    const battery = openObd.charge;
    if (battery === null && ![openObd.charge, openObd.batteryTemperatureC, openObd.hvVoltage].some(Number.isFinite)) {
      throw new Error('Home Assistant OpenOBD sensors unavailable');
    }
    const updated = new Date(obdResults[0]?.value?.last_updated ?? '');
    return {
      battery,
      source: 'home-assistant',
      batteryProvider: battery === null ? null : 'openobd',
      batteryRecent: battery !== null && openObd.recent,
      openObd,
      dashboard,
      charging,
      displayName: 'Born',
      reportedAt: battery === null ? null : measuredAt,
      updatedAt: Number.isFinite(updated.getTime()) ? updated.toISOString() : null,
      stale: false,
    };
  }

  async function refresh() {
    checked = now();
    try {
      reading = await readHomeAssistant();
    } catch (error) {
      console.error('Home Assistant refresh failed:', error.message);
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
  const haUrl = process.env.HA_URL?.trim();
  const haToken = process.env.HA_TOKEN?.trim();
  createDashboard({ haUrl, haToken }).listen(8791, process.env.LISTEN_HOST || '127.0.0.1');
}
