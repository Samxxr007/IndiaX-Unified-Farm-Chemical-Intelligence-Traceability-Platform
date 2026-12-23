import { apiClient } from './client';
// Temporary, browser-memory demonstration of the same contracts as the live API.
// No demo operation is sent to PostgreSQL or to a live account.
const newId = () => crypto.randomUUID();
const date = (days = 0) => new Date(Date.now() - days * 86400000).toISOString();
const users: any[] = [
  ['FARMER','Sameer Patil','farmer'], ['VETERINARIAN','Dr. Kavita Deshmukh','vet'], ['LABORATORY','Dr. A. K. Sharma','lab'], ['REGULATOR','Rajesh Varma','regulator'], ['ADMIN','System Administrator','admin'], ['FARMER','Sample applicant','applicant']
].map(([role,fullName,handle]) => ({id:'demo-'+handle, role, fullName, email:handle+'@indiax.app', _count:{ownedFarms:handle==='farmer'?1:0}}));
const sampleBatch = {id:newId(),batchCode:'DEMO-'+newId(),harvestDate:date(2),quantity:450,quantityUnit:'kg',status:'UNDER_REVIEW',updatedAt:date(),cropCycle:{crop:{name:'Tomato'}},labResults:[{chemical:'Example analyte',sampleCode:'SAMPLE-001',testDate:date(1),testMethod:'Example assay',measuredValue:0.1,laboratory:'Sample laboratory'}]};
let farms: any[] = [{id:newId(),name:'Sahyadri Agro Estate',district:'Nashik',state:'Maharashtra',totalAreaHectares:12,memberIds:users.slice(1,4).map(u=>u.id),
 fields:[{id:newId(),name:'North parcel',areaHectares:4,latitude:19.9975,longitude:73.7898,cropCycles:[{crop:{name:'Tomato'},plantingDate:date(90),expectedHarvestDate:date(2)}],applications:[{id:newId(),chemical:{tradeName:'Coragen 18.5 SC',activeIngredient:'Chlorantraniliprole'},applicationDate:date(21),quantity:100,quantityUnit:'ml',applicationMethod:'SPRAY'}],harvestBatches:[sampleBatch]}],
 livestockUnits:[{id:newId(),name:'Dairy Herd Alpha',species:'CATTLE',headcount:24,treatments:[{id:newId(),chemical:{tradeName:'Example veterinary product',activeIngredient:'Example substance'},startDate:date(5),dose:10,doseUnit:'ml',diagnosis:'Sample case',withdrawalPeriodDays:7,route:'ORAL'}]}]}];
// The demonstration is deliberately populated with fictional crop and livestock records.
const demoFarm=farms[0];
const extraField=(name:string,crop:string,area:number,lat:number,lon:number,plant:number,harvest:number)=>({id:newId(),name,areaHectares:area,latitude:lat,longitude:lon,cropCycles:[{crop:{name:crop},plantingDate:date(plant),expectedHarvestDate:date(harvest)}],applications:[],harvestBatches:[]});
const east=extraField('East parcel','Rice',3,19.9991,73.7922,75,-12);
const south=extraField('South parcel','Wheat',2.5,19.9945,73.7901,55,-28);
demoFarm.fields.push(east,south);
const addSampleApplication=(field:any,name:string,activeIngredient:string,days:number,quantity:number)=>field.applications.push({id:newId(),chemical:{tradeName:name,activeIngredient},applicationDate:date(days),quantity,quantityUnit:'ml',applicationMethod:'SPRAY'});
addSampleApplication(demoFarm.fields[0],'Coragen 18.5 SC','Chlorantraniliprole',5,80);
addSampleApplication(east,'Neem Baan 10000 PPM','Azadirachtin',12,200);
addSampleApplication(south,'Tilt 25 EC','Propiconazole',18,75);
const addSampleBatch=(field:any,status:string,days:number,quantity:number)=>field.harvestBatches.push({id:newId(),batchCode:'DEMO-'+newId(),harvestDate:date(days),quantity,quantityUnit:'kg',status,updatedAt:date(),cropCycle:field.cropCycles[0],labResults:status==='VERIFIED'?[{chemical:'Example analyte',sampleCode:'SAMPLE-002',testDate:date(days-1),testMethod:'Example assay',measuredValue:0.08,laboratory:'Sample laboratory'}]:[]});
addSampleBatch(demoFarm.fields[0],'VERIFIED',10,380);
addSampleBatch(east,'PENDING',4,650);
demoFarm.livestockUnits.push({id:newId(),name:'Goat Unit Beta',species:'GOAT',headcount:16,treatments:[{id:newId(),chemical:{tradeName:'Example veterinary product B',activeIngredient:'Example substance B'},startDate:date(12),dose:5,doseUnit:'ml',diagnosis:'Fictional case',withdrawalPeriodDays:5,route:'ORAL'}]});
let rules: any[] = [{id:newId(),commodity:'Tomato',chemical:{activeIngredient:'Example analyte'},value:0.2,sourceReference:'Fictional sample limit — demonstration only'}];
let audit: any[] = [];
let alerts: any[] = [{id:newId(),role:"FARMER",title:"Sample laboratory report",message:"One fictional harvest batch is awaiting regulatory review."},{id:newId(),role:"LABORATORY",title:"Sample harvest queue",message:"A fictional batch is awaiting a measurement."},{id:newId(),role:"REGULATOR",title:"Sample evidence review",message:"One fictional batch has reported measurements."}];
const clone = <T,>(value:T):T => structuredClone(value);
const norm = (v:string) => v.trim().toLowerCase();
const need = (v:any, msg='Record not found') => {if(!v) throw new Error(msg); return v;};
const match = (crop:string, analyte:string, value:number) => {
 const r=rules.find(r=>norm(r.commodity)===norm(crop)&&norm(r.chemical.activeIngredient)===norm(analyte));
 return r ? {result:value<=r.value?'WITHIN LIMIT':'EXCEEDS LIMIT',limit:r.value,source:r.sourceReference} : {result:'NO RULE'};
};
export async function demoRequest(endpoint:string, role:string, body?:any):Promise<any>{
 const actor=users.find(u=>u.role===role);
 const visible=farms.filter(f=>role==='FARMER'||f.memberIds.includes(actor?.id));
 const batches=visible.flatMap(f=>f.fields.flatMap((field:any)=>field.harvestBatches.map((b:any)=>({f,field,b}))));
 const showBatch=({field,b}:any)=>({...b,crop:b.cropCycle.crop.name,field:field.name,labResults:b.labResults.map((r:any)=>({...r,...match(b.cropCycle.crop.name,r.chemical,r.measuredValue)}))});
 if(!body){
  if(endpoint==='/ledger') return clone(visible.map(f=>({...f,fields:role==='VETERINARIAN'?[]:f.fields})));
  if(endpoint==='/workspace') return clone({role,alerts:alerts.filter(a=>a.role===role),rules:role==='VETERINARIAN'?[]:rules,farms:role==='ADMIN'?[]:visible.map(f=>({id:f.id,name:f.name,district:f.district,members:role==='FARMER'?users.filter(u=>f.memberIds.includes(u.id)):[],batches:role==='VETERINARIAN'?[]:batches.filter(x=>x.f===f).map(showBatch)})),...(role==='ADMIN'?{users,audit}: {})});
  if(endpoint.startsWith('/ledger/batch/')){const b=farms.flatMap(f=>f.fields.flatMap((x:any)=>x.harvestBatches)).find(b=>b.batchCode===decodeURIComponent(endpoint.split('/').at(-1)!));return clone(need(b));}
 }
 if(endpoint==='/ledger'){
  const id=newId(), chemical={tradeName:body.tradeName,activeIngredient:body.activeIngredient};
  if(body.kind==='farm'){farms.push({...body,id,totalAreaHectares:Number(body.totalAreaHectares),fields:[],livestockUnits:[],memberIds:[]});return {id};}
  const f=need(visible.find(f=>f.id===body.farmId));
  if(body.kind==='field' && (Number(body.areaHectares)+f.fields.reduce((n:number,x:any)=>n+x.areaHectares,0)>f.totalAreaHectares||body.expectedHarvestDate<body.plantingDate))throw new Error('Check field area and crop dates.');
  if(body.kind==='field') f.fields.push({id,name:body.name,areaHectares:Number(body.areaHectares),latitude:body.latitude?Number(body.latitude):null,longitude:body.longitude?Number(body.longitude):null,cropCycles:[{crop:{name:body.crop},plantingDate:body.plantingDate,expectedHarvestDate:body.expectedHarvestDate}],applications:[],harvestBatches:[]});
  if(body.kind==='unit') f.livestockUnits.push({id,name:body.name,species:body.species,headcount:Number(body.headcount),treatments:[]});
  if(body.kind==='application') need(f.fields.find((x:any)=>x.id===body.fieldId)).applications.push({id,chemical,applicationDate:body.date,quantity:Number(body.quantity),quantityUnit:body.quantityUnit,applicationMethod:body.applicationMethod});
  if(body.kind==='treatment') need(f.livestockUnits.find((x:any)=>x.id===body.unitId)).treatments.push({id,chemical,startDate:body.date,dose:Number(body.quantity),doseUnit:body.quantityUnit,diagnosis:body.diagnosis,route:body.route,withdrawalPeriodDays:Number(body.withdrawalPeriodDays)});
  if(body.kind==='batch'){const field=need(f.fields.find((x:any)=>x.id===body.fieldId));field.harvestBatches.push({id,batchCode:'DEMO-'+id,harvestDate:body.date,quantity:Number(body.quantity),quantityUnit:'kg',status:'PENDING',updatedAt:date(),cropCycle:field.cropCycles[0],labResults:[]});}
  return {id};
 }
 if(endpoint==='/workspace'){
  switch(body.action){
   case 'read':alerts=alerts.filter(a=>a.id!==body.notificationId||a.role!==role);break;
   case 'assign':{const f=need(visible.find(f=>f.id===body.farmId));const u=need(users.find(u=>norm(u.email)===norm(body.email)&&['VETERINARIAN','LABORATORY','REGULATOR'].includes(u.role)),'No approved sample specialist with this email.');if(f.memberIds.includes(u.id))throw new Error('Already assigned.');f.memberIds.push(u.id);alerts.push({id:newId(),role:u.role,title:f.name,message:'Farm access granted.'});break;}
   case 'remove':{const f=need(visible.find(f=>f.id===body.farmId));f.memberIds=f.memberIds.filter((id:string)=>id!==body.userId);break;}
   case 'role':{const u=need(users.find(u=>u.id===body.userId));if(u.role==='ADMIN'||u._count.ownedFarms)throw new Error('Account is not eligible.');u.role=body.role;farms.forEach(f=>f.memberIds=f.memberIds.filter((id:string)=>id!==u.id));break;}
   case 'rule':rules=rules.filter(r=>norm(r.commodity)!==norm(body.crop)||norm(r.chemical.activeIngredient)!==norm(body.chemical));rules.push({id:newId(),commodity:body.crop,chemical:{activeIngredient:body.chemical},value:Number(body.limit),sourceReference:body.source});break;
   case 'lab':case 'decision':{
    const {b,f}=need(batches.find(x=>x.b.id===body.batchId));
    if(['VERIFIED','REJECTED'].includes(b.status))throw new Error('Review closed.');
    if(body.action==='lab'){
      if(body.testDate<b.harvestDate.slice(0,10)||body.testDate>date().slice(0,10))throw new Error('Test date must be between harvest and today.');
      if(b.labResults.some((r:any)=>r.sampleCode===body.sampleCode&&norm(r.chemical)===norm(body.chemical)))throw new Error('Sample and analyte already recorded.');
      b.labResults.push({chemical:body.chemical,sampleCode:body.sampleCode,laboratory:actor?.fullName,testMethod:body.method,testDate:body.testDate,measuredValue:Number(body.measurement)});b.status='UNDER_REVIEW';
    }else{if(body.version!==b.updatedAt)throw new Error('Refresh before reviewing.');if(body.outcome==='VERIFIED'&&(!b.labResults.length||b.labResults.some((r:any)=>match(b.cropCycle.crop.name,r.chemical,r.measuredValue).result!=='WITHIN LIMIT')))throw new Error('Matching limits and reported evidence required.');b.status=body.outcome;b.notes=body.reason;}
    b.updatedAt=date();alerts.push({id:newId(),role:'FARMER',title:f.name,message:'Batch updated · '+b.batchCode});break;}
   default:throw new Error('Unsupported sample action');
  }
  audit.unshift({action:body.action,entityType:body.action,timestamp:date(),user:actor});
  return {};
 }
 if(endpoint==='/estimate/harvest-safety'){
  const a=need(visible.flatMap(f=>f.fields.flatMap((x:any)=>x.applications)).find(a=>a.id===body.applicationId));const elapsed=Math.max(0,Math.floor((Date.now()-new Date(a.applicationDate).getTime())/86400000)),required=Number(body.phi_days_required);
  return {intervalElapsed:elapsed>=required,daysElapsed:elapsed,phiRequiredDays:required,daysRemaining:Math.max(0,required-elapsed),explanation:'Sample record and entered label interval only; does not establish harvest clearance.'};
 }
 if(endpoint==='/estimate/amr-risk')return {reviewNeeded:Number(body.duration_days)>Number(body.standard_duration_days)||['HPCIA','UNKNOWN'].includes(body.who_cia_category),whoCiaClassification:body.who_cia_category,reasons:['Sample duration comparison. Clinical suitability requires veterinary review.']};
 if(endpoint==='/estimate/one-health')return {alert:'Hypothetical transfer scenario only. No actual contamination detected.',mitigation:'Composting interval alone does not establish safety.'};
 if(endpoint==='/estimate'){
  const f=need(visible.flatMap(f=>f.fields).find((f:any)=>f.applications.some((a:any)=>a.id===body.applicationId)));
  const a=need(f.applications.find((a:any)=>a.id===body.applicationId));
  const {applicationId,...input}=body;
  return apiClient.post('/estimate/demo',{...input,crop:f.cropCycles[0].crop.name,chemical:a.chemical.tradeName,quantity:a.quantity,application_frequency:f.applications.filter((x:any)=>x.applicationDate<=a.applicationDate).length,days_since_last_spray:Math.max(0,Math.floor((Date.now()-new Date(a.applicationDate).getTime())/86400000))});
 }
 throw new Error('Unavailable in sample workspace.');
}
