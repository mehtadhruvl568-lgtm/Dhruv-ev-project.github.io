'use strict';
const wbMode = new URLSearchParams(location.search).get('study') === 'bengal';
const localStudyPath = '/api/local/' + (wbMode ? 'bengal' : 'kolkata');
let imported = null;
async function loadStudy(){
  const response = await fetch(localStudyPath);
  if (!response.ok) throw Error('Could not read the local traffic dataset.');
  imported = await response.json();
  return measurements();
}
const modelName = 'Spatial kernel density';
const measurements = () => imported ?? (wbMode ? WB_TRAFFIC : KOLKATA.traffic);
const answer = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const bounds = {latitude:[-90,90],longitude:[-180,180],dailyTraffic:[0,10000000],evPercentage:[0,100]};

function csvRows(input) {
  const rows=[]; let row=[],cell='',quoted=false;
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(c==='"'){
      if(quoted && input[i+1]==='"'){cell+='"';i++;} else quoted=!quoted;
    } else if(c===',' && !quoted){row.push(cell);cell='';}
    else if(c==='\n'&&!quoted){row.push(cell.trim());rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  if(quoted)throw Error('Unclosed quote in CSV.');
  if(cell||row.length){row.push(cell.trim());rows.push(row);}
  const headers=rows.shift()||[];
  return rows.filter(r=>r.some(v=>v.trim())).map(r=>Object.fromEntries(headers.map((k,i)=>[k.trim(),r[i]])));
}
function normalizeInput(input){
  if(!Array.isArray(input)||!input.length||input.length>5000)throw Error('Import 1–5,000 traffic records.');
  return input.map((p,i)=>{
    const fields={roadName:p.roadName??p.road_name??p.name,latitude:p.latitude??p.lat,longitude:p.longitude??p.lng??p.lon,
      dailyTraffic:p.dailyTraffic??p.daily_traffic??p.vehicles_day,evPercentage:p.evPercentage??p.ev_percentage};
    if(typeof fields.roadName!=='string'||!fields.roadName.trim()||fields.roadName.length>160)throw Error('Missing or invalid road name on row '+(i+1));
    for(const [k,[min,max]] of Object.entries(bounds)){
      if(fields[k]==null||String(fields[k]).trim()==='')throw Error('Missing '+k+' on row '+(i+1));
      const x=Number(fields[k]);if(!Number.isFinite(x)||x<min||x>max)throw Error('Invalid '+k+' on row '+(i+1));
      fields[k]=x;
    }
    return {...fields,id:i+1};
  });
}
function exportCSV(points){
  const cols=['roadName','latitude','longitude','dailyTraffic','evPercentage'];
  const lines=points.map(p=>cols.map(k=>{
    let v=String(p[k]);if(k==='roadName'&&/^[\s]*[=+@-]/.test(v))v="'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  }).join(','));
  return new Response([cols.join(','),...lines].join('\r\n'),{headers:{'Content-Type':'text/csv;charset=utf-8'}});
}
// Same API shapes as the reference client. Imported records are saved by the local Python service.
async function planningAPI(path,opts={}){
  try{
    if(path==='/api/seed/west-bengal')return answer({ready:true});
    if(path==='/api/traffic-points')return answer(await loadStudy());
    if(path.startsWith('/api/exports/traffic-data'))return exportCSV(measurements());
    if(path==='/api/data-imports/upload'){
      const f=opts.body.get('file');
      if(!f||f.size>3000000)throw Error('Choose a CSV or JSON file under 3 MB.');
      const raw=(await f.text()).replace(/^\uFEFF/,'');
      const parsed=/\.json$/i.test(f.name)?JSON.parse(raw):csvRows(raw);
      const rows=normalizeInput(parsed.traffic??parsed);
      const saved=await fetch(localStudyPath,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(rows)});
      if(!saved.ok)throw Error((await saved.json()).error||'Could not save the local import.');
      imported=rows;
      return answer({rows:rows.length});
    }
    const body=opts.body&&typeof opts.body==='string'?JSON.parse(opts.body):{};
    if(path==='/api/demand-predictions')return answer({predictions:buildDemandPredictions(body.stations,measurements())});
    if(path==='/api/llm/providers')return answer({providers:[{id:'local',label:'On-device spatial analysis',configured:true,credentialRequired:false,models:[modelName]}],active:{provider:'local',model:modelName}});
    if(path==='/api/llm/settings')return answer({provider:'local',model:modelName});
    if(path==='/api/llm/analyze'){
      const p=body.prediction, count=p.factors.trafficPointsWithinRadius;
      return answer({provider:'On-device',model:modelName,cached:false,analysis:{
        demandAnalysis:body.station.name+' has a relative density score of '+p.densityScore+'/100 in this scenario.',
        highDensityRegion:p.highDensityRegions.length+' high-density cells inside the 500 m radius.',
        reasoning:count+' local traffic observations contribute using a 180 m Gaussian bandwidth. Scores are relative to other study sites.',
        recommendation:count?'Check on-site access, parking, utility capacity and land rights before using this scenario for installation planning.':'Collect local traffic observations before interpreting this site.',
        suggestedLocation:count?{lat:body.station.lat,lng:body.station.lng}:null,
        confidence:{level:'unknown',score:null,explanation:'The scenario has no independent utilization or parcel survey for validation.'}}});
    }
    if(path==='/api/directions'){
      if(!confirm('This is a simulated planning site. Send your location and the selected coordinates to the public OSRM service to preview a driving route?'))return answer({error:'Route preview cancelled.'},400);
      const xy=[body.origin,body.destination].map(p=>[Number(p.lng).toFixed(5),Number(p.lat).toFixed(5)].join(',')).join(';');
      const response=await fetch('https://router.project-osrm.org/route/v1/driving/'+xy+'?overview=full&geometries=geojson',{signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('The road routing service is unavailable.');
      const {routes}=await response.json();if(!routes?.length)throw Error('No road route was found.');
      return answer({geometry:routes[0].geometry.coordinates,durationSeconds:routes[0].duration,distanceMeters:routes[0].distance});
    }
    if(/^\/api\/stations\/[^/]+\/reviews$/.test(path))return answer({averageRating:0,totalReviews:0,ratingBreakdown:{1:0,2:0,3:0,4:0,5:0},reviews:[]});
    return answer({error:'This demo has no verified station visits.'},403);
  }catch(e){return answer({error:e.message||'Operation failed.'},422);}
}
function siteAnalysis(site){
  const s=site||{},energy=Number(s.estimatedDemand)||0;
  const p=buildDemandPredictions([s],measurements())[0];
  const factors=s.contributions?Object.entries(s.contributions).map(([factor,score])=>({factor,score:Math.round(score*100)/100,impact:'weighted points'})):
    [{factor:'Reference score',score:s.score,impact:'scenario'},{factor:'Nearby traffic observations',score:p.factors.trafficPointsWithinRadius,impact:'within 500 m'}];
  return {overallScore:s.score,demandForecast:{current:energy,oneYear:Math.round(energy*1.05),threeYear:Math.round(energy*1.05**3)},suitabilityFactors:factors,riskLevel:'unverified',
    recommendations:['Confirm demand with a traffic survey.','Verify utility capacity and parcel access.'],
    insights:s.aiInsights+' Forecasts illustrate 5% annual growth. Initial site scores are fixed to the study; imports update the 500 m density analysis.'};
}
function connectMap(map){
  const handle=event=>{
    const site=event.detail;
    map.setView([site.lat,site.lng],15);
    const pins=[];
    map.eachLayer(l=>{if(l.options?.icon?.options?.className==='station-icon')pins.push(l);});
    const pin=pins.find(l=>Math.abs(l.getLatLng().lat-site.lat)<1e-7&&Math.abs(l.getLatLng().lng-site.lng)<1e-7);
    if(pin){pin.fire('click');pin.openPopup();}
  };
  window.addEventListener('plan-focus',handle);
  const size=new ResizeObserver(()=>map.invalidateSize({pan:false}));size.observe(map.getContainer());
  const errEl=document.createElement('a');errEl.className='tile-warning';errEl.href='offline.html';errEl.textContent='Street map unavailable · Open offline site map';errEl.hidden=true;
  map.getContainer().append(errEl);
  const error=e=>{if(e.target?.classList?.contains('leaflet-tile'))errEl.hidden=false;};
  const load=e=>{if(e.target?.classList?.contains('leaflet-tile'))errEl.hidden=true;};
  map.getContainer().addEventListener('error',error,true);map.getContainer().addEventListener('load',load,true);
  window.activePlanMap=map;
  return ()=>{size.disconnect();errEl.remove();window.removeEventListener('plan-focus',handle);map.getContainer().removeEventListener('error',error,true);map.getContainer().removeEventListener('load',load,true);if(window.activePlanMap===map)window.activePlanMap=null;};
}
function workspaceBar(jsx,React,sites){
  const [query,setQuery]=React.useState('');
  const [open,setOpen]=React.useState(false);
  const choose=site=>{setQuery(site.location);setOpen(false);
    if(!window.activePlanMap)document.querySelector('[role="tab"][value="map"]')?.click();
    window.dispatchEvent(new CustomEvent('plan-request-map'));
    setTimeout(()=>window.dispatchEvent(new CustomEvent('plan-focus',{detail:site})),120);
  };
  const matches=sites.filter(s=>s.location.toLowerCase().includes(query.toLowerCase()));
  return jsx.jsxs('div',{className:'workspace-tools',children:[
    jsx.jsx('select',{'aria-label':'Study dataset',value:wbMode?'bengal':'kolkata',onChange:e=>{const url=new URL(location.href);url.searchParams.set('study',e.target.value);location.assign(url.href);},children:['kolkata','bengal'].map(x=>jsx.jsx('option',{value:x,children:x==='kolkata'?'Kolkata · 25 ranked sites':'West Bengal · reference demo'},x))}),
    jsx.jsxs('div',{className:'place-search',children:[
      jsx.jsx('input',{type:'search','aria-label':'Search locality or site',placeholder:'Search Salt Lake, New Town…',value:query,onChange:e=>{setQuery(e.target.value);setOpen(true);},
        onFocus:()=>setOpen(true),onBlur:()=>setTimeout(()=>setOpen(false),160),onKeyDown:e=>{if(e.key==='Escape')setOpen(false);if(e.key==='Enter'&&matches.length)choose(matches[0]);}}),
      open&&jsx.jsx('div',{className:'results',children:matches.length?matches.map(s=>jsx.jsx('button',{type:'button',onClick:()=>choose(s),children:s.location},s.id)):jsx.jsx('p',{children:'No matching sites'})})]}),
    jsx.jsx('a',{href:'offline.html',className:'offline-link',children:'Offline map'})
  ]});
}
