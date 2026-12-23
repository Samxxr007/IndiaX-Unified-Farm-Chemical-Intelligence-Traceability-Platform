import { useState } from 'react';
import { Sprout, LayoutDashboard, MapPin, Trees, Wheat, FlaskConical, Stethoscope, ShieldAlert, QrCode, FileSpreadsheet, Users, Bell, LogOut, Menu, X, ShieldCheck, Database, Calendar } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Ledger } from './Ledger';
import { Workspace } from './Workspace';
import './workspace.css';

const items = {
 dashboard: {label:'Executive overview',icon:LayoutDashboard},
 farms: {label:'Holding & estates',icon:MapPin},
 fields: {label:'Fields & parcels',icon:Trees},
 crops: {label:'Crop cycles',icon:Wheat},
 applications: {label:'Chemical applications',icon:FlaskConical},
 livestock: {label:'Livestock & AMU',icon:Stethoscope},
 calendar: {label:'Withdrawal calendar',icon:Calendar},
 risk: {label:'Diagnostic intelligence',icon:ShieldAlert},
 traceability: {label:'Traceability & QR',icon:QrCode},
 lab: {label:'Laboratory reports',icon:FlaskConical},
 reviews: {label:'Batch reviews',icon:ShieldCheck},
 rules: {label:'Residue limit registry',icon:Database},
 team: {label:'Farm team & access',icon:Users},
 reports: {label:'Reports & dossiers',icon:FileSpreadsheet},
 accounts: {label:'Account roles',icon:Users},
 audit: {label:'System audit ledger',icon:FileSpreadsheet},
 inbox: {label:'Notifications',icon:Bell},
};
type Page = keyof typeof items;
const group = (label:string, pages:Page[])=>({label,pages});
const menus:Record<string,ReturnType<typeof group>[]> = {
 FARMER:[group('AGRONOMY COCKPIT',['dashboard','farms','fields','crops']),group('OPERATIONS & COMPLIANCE',['applications','livestock','risk','traceability','lab','rules','reports','team','inbox'])],
 VETERINARIAN:[group('VETERINARY STEWARDSHIP',['dashboard','livestock','calendar']),group('RECORDS & REVIEW',['risk','reports','inbox'])],
 LABORATORY:[group('LABORATORY OPERATIONS',['dashboard','lab','traceability','farms']),group('STANDARDS & AUDITS',['rules','reports','inbox'])],
 REGULATOR:[group('FOOD-SAFETY SURVEILLANCE',['dashboard','farms','reviews','traceability']),group('STANDARDS & AUDITS',['rules','reports','inbox'])],
 ADMIN:[group('PLATFORM GOVERNANCE',['dashboard','accounts','rules']),group('SYSTEM & SECURITY',['audit','inbox'])],
};
const personas = [['FARMER','Farmer'],['VETERINARIAN','Veterinarian'],['LABORATORY','Laboratory'],['REGULATOR','Regulator'],['ADMIN','Administrator']] as const;
export function Portal(){
 const {user,isDemo,currentRoute,setCurrentRoute,switchRole,logout}=useApp();
 const role=user?.role||'FARMER', groups=menus[role]||menus.FARMER;
 const allowed=groups.flatMap(g=>g.pages);
 const page=allowed.includes(currentRoute as Page)?currentRoute as Page:'dashboard';
 const [mobile,setMobile]=useState(false);
 const [farmId,setFarmId]=useState('');
 const go=(p:Page)=>{setCurrentRoute(p);setMobile(false);};
 const ledgerPages:Page[]=['dashboard','farms','fields','crops','applications','livestock','calendar','risk','traceability','reports'];
 const useLedger=['FARMER','VETERINARIAN'].includes(role)&&ledgerPages.includes(page);
 const roleLabel=personas.find(r=>r[0]===role)?.[1]||role;
 const header=page==='dashboard'?({VETERINARIAN:'Veterinary AMU cockpit',LABORATORY:'Laboratory cockpit',REGULATOR:'Surveillance command',ADMIN:'Platform governance'}[role]||items[page].label):items[page].label;
 return <div className="ix-portal">
  {mobile && <button className="ix-portal-scrim" aria-label="Close menu" onClick={()=>setMobile(false)}/>}
  <aside className={'ix-portal-sidebar '+(mobile?'is-open':'')}>
   <button className="ix-portal-brand" onClick={()=>go('dashboard')}><span className="ix-portal-logo"><Sprout size={22}/></span><span><b>IndiaX</b><small>Chemical & Traceability</small></span></button>
   <div className="ix-portal-role"><span className="ix-portal-dot"/><div><b>{roleLabel}</b><small>{isDemo?'Sample workspace':'Authenticated workspace'}</small></div><button className="ix-mobile-close" onClick={()=>setMobile(false)} aria-label="Close navigation"><X size={18}/></button></div>
   <nav className="ix-portal-menu" aria-label="Main navigation">{groups.map(g=><div key={g.label}><h2>{g.label}</h2>{g.pages.map(p=>{const Icon=items[p].icon;return <button key={p} aria-current={page===p?'page':undefined} onClick={()=>go(p)}><Icon size={17}/><span>{items[p].label}</span></button>;})}</div>)}</nav>
   <div className="ix-portal-profile"><div className="ix-portal-avatar">{user?.fullName?.slice(0,2).toUpperCase()}</div><div><b>{user?.fullName}</b><small>{roleLabel}</small></div><button onClick={logout} aria-label="Sign out"><LogOut size={17}/></button></div>
  </aside>
  <div className="ix-portal-main">
   <header className="ix-portal-top"><button className="ix-mobile-menu" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu size={22}/></button><div><small>IndiaX / {roleLabel}</small><b>{header}</b></div><div className="ix-portal-top-actions">{isDemo?<label className="ix-role-select"><span>Demo role</span><select aria-label="Demo role" value={role} onChange={e=>{switchRole(e.target.value as typeof personas[number][0]);setMobile(false);}}>{personas.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>:<span className="ix-live-indicator"><span className="ix-portal-dot"/> Live workspace</span>}<button aria-label="Notifications" onClick={()=>go('inbox')}><Bell size={19}/></button></div></header>
   <div className="ix-portal-content">
    {isDemo && <div className="ix-demo-banner">Demo session · Sample records stay in this browser session. No live account or database changes.</div>}
    {useLedger?<Ledger key={role+'-'+page+'-'+isDemo} page={page} selectedFarmId={farmId} onFarmChange={setFarmId}/>:<Workspace key={role+'-'+page+'-'+isDemo} page={page} selectedFarmId={farmId} onFarmChange={setFarmId}/>}
   </div>
  </div>
 </div>;
}
