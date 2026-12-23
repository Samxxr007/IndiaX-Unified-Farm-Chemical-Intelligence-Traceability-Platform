import { lazy, Suspense, useMemo, useState } from 'react';
import { ArrowUpRight, Activity, Bell, CalendarDays, Check, ChevronRight, CircleDot, ClipboardList, FlaskConical, Layers3, MapPin, Plus, QrCode, ShieldCheck, Sprout, Stethoscope, Wheat } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, BarChart, Bar } from 'recharts';
import type { Farm, Kind, RecordRow } from '../../pages/Ledger';
const ParcelMap = lazy(()=>import('./ParcelMap'));
type Alert = {id:string;title:string;message:string};
type Metric = {label:string;value:number|string;detail:string;icon:typeof Sprout;route:string;color:string};
const daysBetween=(d:string)=>Math.floor((Date.now()-new Date(d).getTime())/86400000);
const fmt=(d:string)=>new Date(d).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
const count=(n:number)=>n.toLocaleString('en-IN');
const dayKey=(d:Date)=>d.toISOString().slice(0,10);
const stages=[['PENDING','Awaiting report','#9b9e91'],['UNDER_REVIEW','In review','#5686ad'],['HOLD','On hold','#c48537'],['VERIFIED','Verified','#398258'],['REJECTED','Rejected','#b85f4c']] as const;
const colors=['#326e4d','#6393a2','#bc8744'];
function Panel({title,subtitle,action,children}:{title:string;subtitle?:string;action?:React.ReactNode;children:React.ReactNode}){
 return <section className="ix-dash-card"><div className="ix-dash-card-head"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</div>{children}</section>;
}
function LinkButton({label,onClick}:{label:string;onClick:()=>void}){return <button type="button" className="ix-dash-link" onClick={onClick}>{label}<ArrowUpRight size={14}/></button>}
export function MetricDeck({metrics}:{metrics:Metric[]}){return <div className="ix-dash-kpis">{metrics.map(m=><div className="ix-dash-kpi" key={m.label}><div className="ix-dash-kpi-top"><span>{m.label}</span><span className="ix-dash-icon" style={{background:m.color+'18',color:m.color}}><m.icon size={19}/></span></div><b>{m.value}</b><small>{m.detail}</small></div>)}</div>}
export function OperationsDashboard({farm,farms,rows,vet,onNavigate,onCreate,alerts,loaded,userName,isDemo}:{farm?:Farm;farms:Farm[];rows:RecordRow[];vet:boolean;onNavigate:(route:string)=>void;onCreate:(kind:Kind)=>void;alerts:Alert[]|null;loaded:boolean;userName:string;isDemo:boolean}){
 const [range,setRange]=useState(30);
 const fields=farm?.fields||[],herds=farm?.livestockUnits||[];
 const batches=fields.flatMap(f=>f.harvestBatches);
 const treatments=herds.flatMap(u=>u.treatments.map(t=>({...t,herd:u.name})));
 const apps=fields.flatMap(f=>f.applications);
 const headcount=herds.reduce((sum,u)=>sum+u.headcount,0);
 const recordedArea=fields.reduce((sum,f)=>sum+f.areaHectares,0);
 const registeredArea=farm?.totalAreaHectares||0;
 const activeIntervals=treatments.filter(t=>daysBetween(t.startDate)<t.withdrawalPeriodDays);
 const statuses=stages.map(([key,name,color])=>({name,color,value:batches.filter(b=>b.status===key).length}));
 const recordMix=[{name:'Applications',value:apps.length,color:colors[0]},{name:'Treatments',value:treatments.length,color:colors[1]},{name:'Harvests',value:batches.length,color:colors[2]}];
 const metrics:Metric[]=vet?[
  {label:'Assigned farms',value:loaded?count(farms.length):'—',detail:'Farms available to your account',icon:MapPin,route:'dashboard',color:'#316f52'},
  {label:'Animals in herds',value:loaded?count(headcount):'—',detail:`${herds.length} recorded units`,icon:Stethoscope,route:'livestock',color:'#447b91'},
  {label:'Treatment records',value:loaded?count(treatments.length):'—',detail:'Recorded administrations',icon:ClipboardList,route:'livestock',color:'#a57a35'},
  {label:'Entered intervals active',value:loaded?count(activeIntervals.length):'—',detail:'Based on recorded dates',icon:CalendarDays,route:'calendar',color:'#ad6553'}
 ]:[
  {label:'Registered holdings',value:loaded?count(farms.length):'—',detail:farm?`${registeredArea} ha selected holding`:'Register your first holding',icon:MapPin,route:'farms',color:'#316f52'},
  {label:'Recorded parcels',value:loaded?count(fields.length):'—',detail:`${recordedArea.toFixed(1)} ha recorded`,icon:Layers3,route:'fields',color:'#447b91'},
  {label:'Chemical & treatment entries',value:loaded?count(apps.length+treatments.length):'—',detail:`${apps.length} crop · ${treatments.length} animal`,icon:FlaskConical,route:'applications',color:'#a57a35'},
  {label:'Harvest batches',value:loaded?count(batches.length):'—',detail:`${batches.filter(b=>b.status==='VERIFIED').length} evidence verified`,icon:QrCode,route:'traceability',color:'#528054'}
 ];
 const trend=useMemo(()=>{
  const dates=range===7?7:range===30?6:9,step=range===7?1:range===30?5:10;
  return Array.from({length:dates},(_,i)=>{const end=new Date();end.setUTCHours(23,59,59,999);end.setUTCDate(end.getUTCDate()-(dates-1-i)*step);const start=new Date(end);start.setUTCDate(start.getUTCDate()-step+1);start.setUTCHours(0,0,0,0);const bucket=rows.filter(r=>r.date.slice(0,10)>=dayKey(start)&&r.date.slice(0,10)<=dayKey(end));return{date:fmt(dayKey(start)),Applications:bucket.filter(r=>r.kind==='Application').length,Treatments:bucket.filter(r=>r.kind==='Treatment').length,Harvests:bucket.filter(r=>r.kind==='Harvest').length};});
 },[rows,range]);
 const steps=vet?[{name:'Get farm access',desc:'Ask a farmer to grant access to your account.',done:farms.length>0,route:'inbox'},{name:'Review assigned herds',desc:'View the animals under your care.',done:herds.length>0,route:'livestock'},{name:'Record a treatment',desc:'Log administration and entered withdrawal dates.',done:treatments.length>0,kind:'treatment' as Kind,route:'livestock'}]:[
  {name:'Register your holding',desc:'Farm identity, district and area.',done:farms.length>0,kind:'farm' as Kind,route:'farms'},
  {name:'Add your first parcel',desc:'Crop, planting and expected harvest dates.',done:fields.length>0,kind:'field' as Kind,route:'fields'},
  {name:'Log your first operation',desc:'Record a chemical application or livestock treatment.',done:apps.length+treatments.length>0,kind:(fields.length?'application':'unit') as Kind,route:'applications'},
  {name:'Record a harvest batch',desc:'Create a traceability link for evidence review.',done:batches.length>0,kind:'batch' as Kind,route:'traceability'}
 ];
 const completed=steps.filter(s=>s.done).length,next=steps.find(s=>!s.done);
 const canCreate=(kind:Kind)=>kind==='farm'||!!farm&&(kind==='field'||kind==='unit'||(kind==='application'||kind==='batch')&&fields.length>0||kind==='treatment'&&herds.length>0);
 const run=(kind:Kind)=>{if(canCreate(kind))onCreate(kind);else if(!farm&&!vet)onCreate('farm');else if(!vet)onCreate(kind==='treatment'?'unit':'field');else onNavigate('livestock');};
 const quick=vet?[{label:'Log treatment',desc:'Administration entry',icon:Stethoscope,kind:'treatment' as Kind},{label:'Withdrawal calendar',desc:'Review recorded intervals',icon:CalendarDays,route:'calendar'},{label:'AMU diagnostics',desc:'Review treatment records',icon:Activity,route:'risk'}]:[{label:'Log application',desc:'Pesticide or crop input',icon:FlaskConical,kind:'application' as Kind},{label:'Log treatment',desc:'Livestock administration',icon:Stethoscope,kind:'treatment' as Kind},{label:'Record harvest',desc:'Create a batch passport',icon:QrCode,kind:'batch' as Kind},{label:'Diagnostics',desc:'Advisory & model tools',icon:Activity,route:'risk'}];
 const trendTotal=trend.reduce((n,d)=>n+d.Applications+d.Treatments+d.Harvests,0);
 return <div className="ix-dashboard">
  <section className="ix-dash-welcome"><div><span className="ix-dash-eyebrow"><CircleDot size={12}/> {isDemo?'Sample operations':'Farm operations'} · {new Date().toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})}</span><h2>Welcome, {userName.split(' ')[0]||'there'}.</h2><p>{farm?`${farm.name} · ${farm.district}, ${farm.state}`:'Set up your workspace to start tracking agricultural activity.'}</p></div><div className="ix-dash-welcome-right">{!vet&&<button type="button" className="ix-dash-primary" onClick={()=>run(farm?'field':'farm')}><Plus size={17}/>{farm?'Add parcel':'Register holding'}</button>}<button type="button" onClick={()=>onNavigate('reports')}>View reports <ArrowUpRight size={15}/></button></div></section>
  <MetricDeck metrics={metrics}/>
  <div className="ix-dash-quick">{quick.map(q=><button type="button" key={q.label} onClick={()=>q.kind?run(q.kind):onNavigate(q.route!)}><span className="ix-dash-icon"><q.icon size={19}/></span><span><b>{q.label}</b><small>{q.desc}</small></span><ChevronRight size={15}/></button>)}</div>
  <div className="ix-dash-grid ix-dash-grid-main">
   <Panel title="Operational activity" subtitle="Recorded events by date" action={<div className="ix-dash-period">{[7,30,90].map(n=><button type="button" key={n} aria-pressed={range===n} onClick={()=>setRange(n)}>{n}D</button>)}</div>}>
    <div className="ix-dash-chart"><ResponsiveContainer width="100%" height={210}><AreaChart data={trend} margin={{top:8,left:-28,right:8,bottom:0}}><defs>{colors.map((c,i)=><linearGradient key={c} id={'ixTrend'+i} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity={.3}/><stop offset="100%" stopColor={c} stopOpacity={.015}/></linearGradient>)}</defs><CartesianGrid stroke="#e8ebe5" vertical={false} strokeDasharray="3 3"/><XAxis dataKey="date" tickLine={false} axisLine={false} tick={{fontSize:10,fill:'#66756a'}}/><YAxis allowDecimals={false} domain={[0,'auto']} tickLine={false} axisLine={false} tick={{fontSize:10,fill:'#66756a'}}/><Tooltip contentStyle={{fontSize:12,borderRadius:8}}/>{['Applications','Treatments','Harvests'].map((key,i)=><Area key={key} type="monotone" dataKey={key} stroke={colors[i]} fill={'url(#ixTrend'+i+')'} strokeWidth={2} isAnimationActive={false}/>)}</AreaChart></ResponsiveContainer>{trendTotal===0&&<div className="ix-dash-chart-note">No recorded events in this period</div>}</div>
    <div className="ix-dash-legend">{recordMix.map(r=><span key={r.name}><i style={{background:r.color}}/>{r.name} <b>{trend.reduce((n,d)=>n+d[r.name as 'Applications'|'Treatments'|'Harvests'],0)}</b></span>)}</div>
   </Panel>
   <Panel title={completed===steps.length?'Workspace ready':'Workspace setup'} subtitle={`${completed} of ${steps.length} milestones completed`}>
    <div className="ix-dash-progress"><span style={{width:`${completed/steps.length*100}%`}}/></div>
    <div className="ix-dash-steps">{steps.map((s,i)=><button key={s.name} type="button" onClick={()=>s.done||!s.kind?onNavigate(s.route):run(s.kind)}><span className={'ix-dash-step '+(s.done?'done':'')}>{s.done?<Check size={14}/>:i+1}</span><span><b>{s.name}</b><small>{s.desc}</small></span><ChevronRight size={14}/></button>)}</div>
    {next&&<button type="button" className="ix-dash-primary ix-dash-full" onClick={()=>next.kind?run(next.kind):onNavigate(next.route)}>Continue setup <ChevronRight size={14}/></button>}
   </Panel>
  </div>
  <div className="ix-dash-grid">
   {!vet?<Panel title="Parcel & crop overview" subtitle="Area and crop records on the selected holding" action={<LinkButton label="All parcels" onClick={()=>onNavigate('fields')}/>}>
    <div className="ix-dash-area"><div><b>{recordedArea.toFixed(1)} <small>ha</small></b><p>Recorded parcel area</p></div><b>{registeredArea?Math.round(recordedArea/registeredArea*100):0}% <small>of holding</small></b></div><div className="ix-dash-progress"><span style={{width:`${registeredArea?Math.min(100,recordedArea/registeredArea*100):0}%`}}/></div>
    {fields.some(f=>f.latitude!=null&&f.longitude!=null)?<Suspense fallback={<p>Loading parcel map…</p>}><ParcelMap fields={fields} compact/></Suspense>:<div className="ix-dash-empty-map"><MapPin size={30}/><b>{fields.length?'No parcel coordinates recorded':'No parcels mapped yet'}</b><small>Add a parcel with its coordinates to display its location.</small><button type="button" onClick={()=>run('field')}>Add a parcel <ArrowUpRight size={13}/></button></div>}
    <div className="ix-dash-records">{fields.slice(0,3).map(f=><button type="button" key={f.id} onClick={()=>onNavigate('crops')}><span className="ix-dash-icon"><Wheat size={16}/></span><span><b>{f.name}</b><small>{f.cropCycles[0]?.crop.name||'No crop'} · {f.areaHectares} ha</small></span><small>{f.cropCycles[0]?.expectedHarvestDate?fmt(f.cropCycles[0].expectedHarvestDate):'No date'}</small></button>)}</div>
   </Panel>:<Panel title="Assigned herds" subtitle="Recorded animal groups" action={<LinkButton label="View herds" onClick={()=>onNavigate('livestock')}/>}><div className="ix-dash-records">{herds.map(u=><button type="button" key={u.id} onClick={()=>onNavigate('livestock')}><span className="ix-dash-icon"><Stethoscope size={16}/></span><span><b>{u.name}</b><small>{u.species}</small></span><b>{u.headcount}</b></button>)}{!herds.length&&<div className="ix-dash-empty"><Stethoscope size={26}/><b>No herds assigned yet</b><small>Herds appear when the farmer shares an estate.</small></div>}</div></Panel>}
   <Panel title="Recorded withdrawal intervals" subtitle="Date comparison, not veterinary clearance" action={<LinkButton label="Livestock" onClick={()=>onNavigate(vet?'calendar':'livestock')}/>}>
    <div className="ix-dash-interval-total"><span className="ix-dash-icon"><CalendarDays size={20}/></span><div><b>{activeIntervals.length}</b><small>Entered intervals not yet elapsed</small></div></div>
    <div className="ix-dash-records">{activeIntervals.slice(0,5).map(t=><button type="button" key={t.id} onClick={()=>onNavigate(vet?'calendar':'livestock')}><span className="ix-dash-icon"><CalendarDays size={16}/></span><span><b>{t.herd}</b><small>{t.chemical.tradeName}</small></span><span className="ix-dash-pending">{Math.max(0,t.withdrawalPeriodDays-daysBetween(t.startDate))}d remaining</span></button>)}</div>
    {!activeIntervals.length&&<div className="ix-dash-empty"><CalendarDays size={25}/><b>{treatments.length?'All entered intervals elapsed':'No treatment intervals recorded'}</b><small>{treatments.length?'Confirm clinical withdrawal instructions separately.':'Record an administration to track its entered interval.'}</small></div>}
   </Panel>
  </div>
  <div className="ix-dash-grid">
   {!vet?<Panel title="Harvest evidence pipeline" subtitle="Status of recorded harvest batches" action={<LinkButton label="Traceability" onClick={()=>onNavigate('traceability')}/>}>
    <div className="ix-dash-pipeline">{stages.map(([key,label,color])=>{const num=batches.filter(b=>b.status===key).length;return <div key={key}><span style={{background:color+'20',color}}><b>{num}</b></span><small>{label}</small></div>})}</div>
    <div className="ix-dash-legend">{statuses.map(r=><span key={r.name}><i style={{background:r.color}}/>{r.name} <b>{r.value}</b></span>)}</div>
    {!batches.length&&<button type="button" className="ix-dash-text-action" onClick={()=>run('batch')}><Plus size={15}/> Record your first harvest</button>}
   </Panel>:<Panel title="Treatment activity" subtitle="Recorded administrations by herd"><div className="ix-dash-chart"><ResponsiveContainer width="100%" height={170}><BarChart data={herds.map(h=>({name:h.name,value:h.treatments.length}))}><XAxis dataKey="name" tick={{fontSize:10}}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="value" fill="#326e4d" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></Panel>}
   <Panel title="Notifications" subtitle="Latest unread workspace updates" action={<LinkButton label="Open inbox" onClick={()=>onNavigate('inbox')}/>}>
    <div className="ix-dash-records">{alerts?.slice(0,4).map(a=><button key={a.id} type="button" onClick={()=>onNavigate('inbox')}><span className="ix-dash-icon"><Bell size={16}/></span><span><b>{a.title}</b><small>{a.message}</small></span><ChevronRight size={14}/></button>)}</div>
    {!alerts?.length&&<div className="ix-dash-empty"><Bell size={25}/><b>{alerts===null?'Notifications unavailable':'No unread notifications'}</b><small>{alerts===null?'Refresh the workspace or check the inbox.':'Farm access, lab reports and review updates arrive here.'}</small></div>}
   </Panel>
  </div>
  <Panel title="Recent operations" subtitle="Latest activity from your selected holding" action={<LinkButton label="Full record history" onClick={()=>onNavigate('reports')}/>}>
   {rows.length?<div className="ix-dash-table-wrap"><table className="ix-dash-table"><thead><tr><th>Record</th><th>Category</th><th>Details</th><th>Date</th><th>Status</th></tr></thead><tbody>{rows.slice(0,6).map((r,i)=><tr key={i}><td><b>{r.title}</b></td><td>{r.kind}</td><td>{r.detail}</td><td>{fmt(r.date)}</td><td>{r.status?r.status.replace(/_/g,' '):'Recorded'}</td></tr>)}</tbody></table></div>:<div className="ix-dash-empty ix-dash-empty-horizontal"><ClipboardList size={28}/><div><b>No operations recorded yet</b><small>Your application, treatment and harvest records will appear here.</small></div><button className="ix-dash-text-action" type="button" onClick={()=>run(vet?'treatment':'application')}>Create a record <ArrowUpRight size={14}/></button></div>}
  </Panel>
 </div>;
}
