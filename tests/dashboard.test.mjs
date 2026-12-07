import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createDashboard} from '../server.mjs';

const measured='2026-12-05T11:52:27Z';
const end=Date.parse(measured)/1000;
const field=(state,unit,time=measured)=>({state:String(state),attributes:{unit_of_measurement:unit,measured_at:time}});
function entities(){return {
 'sensor.born_openobd_charge':field(41.496,'%','2026-12-05T11:52:27.340000+00:00'),
 'sensor.born_openobd_battery_temperature':field(8,'°C'),
 'sensor.born_openobd_hv_voltage':field(393.5,'V'),
 'sensor.born_openobd_measured_at':{state:measured},
 'binary_sensor.born_openobd_reading_recent':{state:'off'},
 'sensor.born_openobd_odometer':field(30310,'km'),
 'sensor.born_openobd_auxiliary_voltage':field(14.5,'V'),
 'sensor.born_openobd_latest_trip':{state:measured,attributes:{started_at:new Date((end-600)*1000).toISOString(),distance_km:3.008,duration_s:600,avg_speed_kmh:15.8,max_speed_kmh:50,charge_series:[[end-599,43],[end-200,42],[end,41.496]]}},
};}
async function run(fields,fn){
 let clock=Date.parse('2026-12-05T16:00:00Z'),offline=false;const calls=[];
 const server=createDashboard({haUrl:'http://ha.test',haToken:'test',now:()=>clock,request:async url=>{
  const id=url.split('/').at(-1);calls.push(id);assert(!id.includes('garage_cupra'));
  if(offline)throw Error('Offline');return {ok:id in fields,status:id in fields?200:404,json:async()=>fields[id]};
 }});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{await fn({origin:`http://127.0.0.1:${server.address().port}`,calls,disconnect(){offline=true;clock+=60001;}})}
 finally{await new Promise(r=>server.close(r));}
}
test('OpenOBD readings and trip are served without VW entities; stale cache survives network failure',async()=>{
 await run(entities(),async({origin,calls,disconnect})=>{
  let r=await fetch(origin+'/api/battery');assert.equal(r.status,200);let data=await r.json();
  assert.equal(data.battery,41.496);assert.equal(data.openObd.batteryTemperatureC,8);assert.equal(data.openObd.hvVoltage,393.5);
  assert.equal(data.dashboard.odometer.value,30310);assert.equal(data.dashboard.auxiliaryVoltage.value,14.5);
  assert.equal(data.dashboard.latestTrip.chargeUsedPercentagePoints,1.504);assert.equal(data.dashboard.latestTrip.chargeSeries.length,3);
  assert.equal(data.reportedAt,'2026-12-05T11:52:27.000Z');assert.equal(calls.length,11);
  for(const key of ['vehicleStatus','rangeKm','plugged'])assert(!(key in data));
  disconnect();r=await fetch(origin+'/api/battery');data=await r.json();assert.equal(data.stale,true);assert.equal(data.battery,41.496);
 });
});
test('optional sensors can be absent without breaking existing battery dashboard',async()=>{
 const f=entities();for(const key of ['sensor.born_openobd_odometer','sensor.born_openobd_auxiliary_voltage','sensor.born_openobd_latest_trip'])delete f[key];
 await run(f,async({origin})=>{const r=await fetch(origin+'/api/battery');assert.equal(r.status,200);const data=await r.json();assert.equal(data.battery,41.496);assert.deepEqual(data.dashboard,{odometer:null,auxiliaryVoltage:null,latestTrip:null});});
});
test('invalid extra units, future times, empty trips and unsafe graph values are excluded',async()=>{
 const f=entities();f['sensor.born_openobd_odometer'].attributes.unit_of_measurement='mi';f['sensor.born_openobd_auxiliary_voltage'].attributes.measured_at='2099-01-01T00:00:00Z';
 f['sensor.born_openobd_latest_trip'].attributes.charge_series.push([end+60,99],[end-400,'42'],[end-300,101]);
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.dashboard.odometer,null);assert.equal(data.dashboard.auxiliaryVoltage,null);assert.equal(data.dashboard.latestTrip.chargeSeries.length,3);});
 f['sensor.born_openobd_latest_trip'].attributes.distance_km=0;
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.dashboard.latestTrip,null);});
});
function browser(data){
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{textContent:'',hidden:false,dataset:{},attributes:{},style:{setProperty(k,v){this[k]=v}},setAttribute(k,v){this.attributes[k]=v},addEventListener(){},disabled:false}]));
 const intervals=[];
 const context={document:{getElementById(id){assert(nodes.has(id),`Missing element ${id}`);return nodes.get(id)},hidden:false},Intl,Date,Number,Boolean,Math,Array,setInterval(fn){intervals.push(fn)},fetch:async()=>({ok:true,redirected:false,json:async()=>data})};
 vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],context);
 return {nodes,context,intervals};
}
test('frontend renders cards, journey, graph, empty state and charge gain correctly',async()=>{
 const data={battery:41.496,displayName:'Born',openObd:{charge:41.496,batteryTemperatureC:8,hvVoltage:393.5,measuredAt:measured,recent:false},dashboard:{odometer:{value:30310,measuredAt:measured},auxiliaryVoltage:{value:14.5,measuredAt:measured},latestTrip:{endedAt:measured,distanceKm:3.008,durationSeconds:600,averageSpeedKmh:15.8,maximumSpeedKmh:50,chargeUsedPercentagePoints:1.504,chargeSeries:[[end-600,43],[end,41.496]]}}};
 const {nodes,context}=browser(data);await new Promise(r=>setTimeout(r,10));
 assert.equal(nodes.get('charge').textContent,'41.5%');assert.equal(nodes.get('temperature').textContent,'8 °C');assert.equal(nodes.get('hv-voltage').textContent,'393.5 V');assert.equal(nodes.get('trip-distance').textContent,'1.9 mi');assert.equal(nodes.get('trip-duration').textContent,'10 min');assert.equal(nodes.get('trip-charge').textContent,'1.5 pp');assert.equal(nodes.get('chart-content').hidden,false);assert(!nodes.get('chart-line').attributes.points.includes('NaN'));
 data.dashboard.latestTrip.chargeUsedPercentagePoints=-1.2;data.dashboard.latestTrip.chargeSeries=[[end-600,100],[end,100]];vm.runInNewContext('render(latest)',context);assert.equal(nodes.get('charge-change-label').textContent,'Charge gained');assert(!nodes.get('chart-line').attributes.points.includes('NaN'));
 data.dashboard={};vm.runInNewContext('render(latest)',context);assert.equal(nodes.get('trip-content').hidden,true);assert.equal(nodes.get('trip-empty').hidden,false);assert.equal(nodes.get('odometer').textContent,'—');
 vm.runInNewContext('refreshFailed=true;freshness()',context);assert.match(nodes.get('freshness').textContent,/Refresh failed/);
});

test('experimental charging values preserve sign and zero; power requires paired timestamps',async()=>{
 const f=entities();
 f['sensor.born_openobd_charger_hv_current']=field(16,'A');
 f['sensor.born_openobd_charging_voltage']=field(400,'V',new Date(Date.parse(measured)+4000).toISOString());
 f['sensor.born_openobd_battery_dc_current']=field(-15.2,'A');
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.charging.experimental,true);assert.equal(data.charging.chargerHvCurrent.value,16);assert.equal(data.charging.batteryDcCurrent.value,-15.2);assert.equal(data.charging.chargerDcPower.value,6.4);});
 f['sensor.born_openobd_charging_voltage'].attributes.measured_at=new Date(Date.parse(measured)+6000).toISOString();
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.charging.chargerDcPower,null);assert.equal(data.charging.chargingVoltage.value,400);});
 f['sensor.born_openobd_charging_voltage']=field(400,'V');f['sensor.born_openobd_charger_hv_current']=field(0,'A');
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.charging.chargerHvCurrent.value,0);assert.equal(data.charging.chargerDcPower.value,0);});
 f['sensor.born_openobd_charger_hv_current']=field(-1,'A');f['sensor.born_openobd_charging_voltage']=field(400,'mV');f['sensor.born_openobd_battery_dc_current']=field(999999,'A');
 await run(f,async({origin})=>{const data=await(await fetch(origin+'/api/battery')).json();assert.equal(data.charging.chargerHvCurrent,null);assert.equal(data.charging.chargingVoltage,null);assert.equal(data.charging.batteryDcCurrent,null);assert.equal(data.charging.chargerDcPower,null);});
});
test('charging cards show raw values, recorded times and historical status; missing fields stay empty',async()=>{
 const data={battery:41.496,openObd:{charge:41.496,measuredAt:measured,recent:false},charging:{experimental:true,chargerHvCurrent:{value:16,measuredAt:measured},chargingVoltage:{value:400,measuredAt:measured},batteryDcCurrent:{value:-15.2,measuredAt:measured},chargerDcPower:{value:6.4,measuredAt:measured}}};
 const {nodes,context}=browser(data);await new Promise(r=>setTimeout(r,10));
 assert.equal(nodes.get('charger-current').textContent,'16 A');assert.equal(nodes.get('charging-voltage').textContent,'400 V');assert.equal(nodes.get('battery-current').textContent,'-15.2 A');assert.equal(nodes.get('charger-power').textContent,'6.4 kW');assert.match(nodes.get('charging-freshness').textContent,/Historical/);assert.match(nodes.get('charger-current-time').textContent,/5 Dec 2026/);
 data.charging={};vm.runInNewContext('render(latest)',context);assert.equal(nodes.get('charger-current').textContent,'—');assert.equal(nodes.get('charger-power').textContent,'—');
 vm.runInNewContext('refreshFailed=true;chargingFreshness()',context);assert.match(nodes.get('charging-freshness').textContent,/Refresh failed/);
});
