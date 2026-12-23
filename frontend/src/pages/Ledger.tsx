import { Estimate } from './Workspace';
import { OperationsDashboard } from '../components/workspace/OperationsDashboard';
import { lazy, Suspense, useEffect, useState } from 'react';
const ParcelMap = lazy(()=>import('../components/workspace/ParcelMap'));
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, Sprout, ShieldCheck } from 'lucide-react';
import { usePortalApi } from '../api/portal';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/Button';
import { TraceabilityTimeline } from '../components/workspace/TraceabilityTimeline';

type Product = {
  id: string;
  chemical: { tradeName: string; activeIngredient: string };
};
type Batch = {
  batchCode: string;
  harvestDate: string;
  quantity: number;
  quantityUnit: string;
  status: string;
  cropCycle?: { crop: { name: string } };
};
export type Farm = {
  id: string;
  name: string;
  district: string;
  state: string;
  totalAreaHectares: number;
  fields: {
    id: string;
    name: string;
    areaHectares: number;
    latitude?: number|null; longitude?: number|null;
    cropCycles: { crop: { name: string }; plantingDate?: string; expectedHarvestDate?: string }[];
    applications: (Product & {
      applicationDate: string;
      quantity: number;
      quantityUnit: string;
      applicationMethod: string;
    })[];
    harvestBatches: Batch[];
  }[];
  livestockUnits: {
    id: string;
    name: string;
    species: string;
    headcount: number;
    treatments: (Product & {
      startDate: string;
      dose: number;
      doseUnit: string;
      diagnosis: string;
      withdrawalPeriodDays: number;
      route: string;
    })[];
  }[];
};

const actions = {
  farm: 'Add farm',
  field: 'Add field',
  unit: 'Add herd',
  application: 'Log application',
  treatment: 'Log treatment',
  batch: 'Record harvest',
};
export type Kind = keyof typeof actions;

function input(name: string, label: string, type = 'text') {
  return (
    <label>
      {label}
      <input
        required
        {...{ name, type }}
        maxLength={100}
        min={
          type === 'number'
            ? name === 'withdrawalPeriodDays'
              ? 0
              : name === 'headcount'
                ? 1
                : 0.000001
            : undefined
        }
        step={
          type === 'number'
            ? name === 'headcount' || name === 'withdrawalPeriodDays'
              ? 1
              : 'any'
            : undefined
        }
      />
    </label>
  );
}

function choose(
  name: string,
  label: string,
  choices: string[] | { id: string; name: string }[],
) {
  return (
    <label>
      {label}
      <select required name={name} defaultValue="">
        <option value="" disabled>
          Select…
        </option>
        {choices.map((v) =>
          typeof v === 'string' ? (
            <option key={v} value={v}>
              {v.replace(/_/g, ' ')}
            </option>
          ) : (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ),
        )}
      </select>
    </label>
  );
}

function fields(kind: Kind, f?: Farm) {
  if (kind === 'farm')
    return (
      <>
        {input('name', 'Farm name')}
        {input('district', 'District')}
        {input('state', 'State')}
        {input('totalAreaHectares', 'Area (ha)', 'number')}
      </>
    );
  if (kind === 'field')
    return (
      <>
        {input('name', 'Field name')}
        {input('areaHectares', 'Area (ha)', 'number')}
        <label>Latitude (optional)<input type='number' name='latitude' min={-90} max={90} step='any'/></label>
        <label>Longitude (optional)<input type='number' name='longitude' min={-180} max={180} step='any'/></label>
        {input('crop', 'Crop')}
        {input('plantingDate', 'Planted on', 'date')}
        {input('expectedHarvestDate', 'Expected harvest', 'date')}
      </>
    );
  if (kind === 'unit')
    return (
      <>
        {input('name', 'Herd or flock name')}
        {choose('species', 'Species', [
          'CATTLE',
          'GOAT',
          'SHEEP',
          'POULTRY',
          'PIG',
          'HORSE',
          'FISH',
        ])}
        {input('headcount', 'Headcount', 'number')}
      </>
    );
  const target =
    kind === 'treatment'
      ? choose('unitId', 'Herd or flock', f!.livestockUnits)
      : choose('fieldId', 'Field', f!.fields);
  return (
    <>
      {target}
      {input('date', 'Record date', 'date')}
      {input(
        'quantity',
        kind === 'batch'
          ? 'Harvest (kg)'
          : kind === 'treatment'
            ? 'Dose'
            : 'Quantity',
        'number',
      )}
      {kind !== 'batch' && (
        <>
          {input('quantityUnit', 'Unit')}
          {input('tradeName', 'Product name')}
          {input('activeIngredient', 'Active ingredient')}
        </>
      )}
      {kind === 'application' && (
        <>
          {choose('chemicalType', 'Category', [
            'INSECTICIDE',
            'FUNGICIDE',
            'HERBICIDE',
            'FERTILIZER',
            'BIO_PESTICIDE',
            'GROWTH_REGULATOR',
          ])}
          {choose('applicationMethod', 'Method', [
            'SPRAY',
            'DRIP',
            'BROADCAST',
            'SEED_TREATMENT',
            'SOIL_APPLICATION',
            'FUMIGATION',
          ])}
        </>
      )}
      {kind === 'treatment' && (
        <>
          {choose('route', 'Route', [
            'ORAL',
            'INJECTION_IM',
            'INJECTION_SC',
            'TOPICAL',
            'FEED_ADDITIVE',
            'INTRAVENOUS',
          ])}
          {input('diagnosis', 'Diagnosis')}
          {input(
            'withdrawalPeriodDays',
            'Prescribed withdrawal (days)',
            'number',
          )}
          <p style={{ gridColumn: '1 / -1', margin: 0 }}>
            Record one administration per entry. Confirm withdrawal instructions
            with your veterinarian.
          </p>
        </>
      )}
    </>
  );
}

function events(f: Farm) {
  return [
    ...f.fields.flatMap((field) => [
      ...field.applications.map((a) => ({
        date: a.applicationDate,
        kind: 'Application',
        title: a.chemical.tradeName,
        detail: [
          field.name,
          a.chemical.activeIngredient,
          a.applicationMethod.replace(/_/g, ' '),
          a.quantity + ' ' + a.quantityUnit,
        ].join(' · '),
        code: '',
        status: '',
      })),
      ...field.harvestBatches.map((b) => ({
        date: b.harvestDate,
        kind: 'Harvest',
        title: 'Harvest · ' + field.name,
        detail: b.quantity + ' ' + b.quantityUnit,
        code: b.batchCode,
        status: b.status,
      })),
    ]),
    ...f.livestockUnits.flatMap((u) =>
      u.treatments.map((t) => ({
        date: t.startDate,
        kind: 'Treatment',
        title: t.chemical.tradeName,
        detail: [
          u.name,
          t.chemical.activeIngredient,
          t.diagnosis,
          t.route.replace(/_/g, ' '),
          t.dose + ' ' + t.doseUnit,
          t.withdrawalPeriodDays + ' days withdrawal',
        ].join(' · '),
        code: '',
        status: '',
      })),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

export type RecordRow = ReturnType<typeof events>[number];

export function Ledger({ page = 'dashboard',selectedFarmId='',onFarmChange }: { page?: string;selectedFarmId?:string;onFarmChange?:(id:string)=>void }) {
  const { user, isDemo, setCurrentRoute } = useApp();
  const apiClient = usePortalApi();
  const overview = page === 'dashboard';
  const pageTitle: Record<string,string> = {dashboard:'Executive overview',farms:'Holding & estates',fields:'Fields & parcels',crops:'Crop cycles',applications:'Chemical applications',livestock:'Livestock & treatments',risk:'Diagnostic intelligence',traceability:'Traceability & QR',reports:'Operational reports',calendar:'Withdrawal calendar'};
  const pageActions: Record<string,Kind[]> = {dashboard:Object.keys(actions) as Kind[],farms:['farm'],fields:['field'],crops:['field'],applications:['application'],livestock:['unit','treatment'],traceability:['batch'],calendar:['treatment']};

  const vet = user?.role === 'VETERINARIAN';
  const [farms, setFarms] = useState<Farm[]>([]);
  const [id, setLocalId] = useState(selectedFarmId);
  const setId=(id:string)=>{setLocalId(id);onFarmChange?.(id);};
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState(false);
  const [alerts,setAlerts]=useState<{id:string;title:string;message:string}[]|null>(null);
  const farm = farms.find((f) => f.id === id) ?? farms[0];

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setFarms(await apiClient.get<Farm[]>('/ledger'));
      if(overview) apiClient.get<{alerts:{id:string;title:string;message:string}[]}>('/workspace').then(r=>setAlerts(r.alerts)).catch(()=>setAlerts(null));
    } catch (e: any) {
      setError('Could not refresh records. ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const result = await apiClient.post<{ id: string }>('/ledger', {
        kind,
        farmId: farm?.id,
        ...values,
      });
      if (kind === 'farm') setId(result.id);
      setSaved(true);
      setKind(null);
      setQuery('');
      await refresh();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  const allRows = farm ? events(farm) : [];
  const rows = allRows.filter(row => page === 'applications' ? row.kind === 'Application' : ['livestock','calendar'].includes(page) ? row.kind === 'Treatment' : page === 'traceability' ? row.kind === 'Harvest' : true);
  const showHistory = ['dashboard','applications','livestock','traceability','reports','calendar'].includes(page);
  const showAssets = ['dashboard','fields','crops','livestock','farms'].includes(page);
  const showEstimate = page === 'risk';
  function download() {
    const sheet = [['Date','Type','Title','Details','Batch','Status'],...rows.map(r=>[r.date.slice(0,10),r.kind,r.title,r.detail,r.code,r.status])].map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([sheet],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='indiax-records.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const totalApplications = farm
    ? farm.fields.reduce((n, f) => n + f.applications.length, 0)
    : 0;
  const totalTreatments = farm
    ? farm.livestockUnits.reduce((n, u) => n + u.treatments.length, 0)
    : 0;
  const totalBatches = farm
    ? farm.fields.reduce((n, f) => n + f.harvestBatches.length, 0)
    : 0;

  const applications = farm
    ? farm.fields.flatMap((f) =>
        f.applications.map((a) => ({
          id: a.id,
          unit: a.quantityUnit,
          label: [
            f.name,
            a.chemical.tradeName,
            a.applicationDate.slice(0, 10),
            a.quantity + ' ' + a.quantityUnit,
          ].join(' · '),
        })),
      )
    : [];

  const treatments = farm
    ? farm.livestockUnits.flatMap((u) =>
        u.treatments.map((t) => ({
          id: t.id,
          label: [
            u.name,
            t.chemical.tradeName,
            t.startDate.slice(0, 10),
            t.dose + ' ' + t.doseUnit,
          ].join(' · '),
        })),
      )
    : [];

  const farmFields = farm
    ? farm.fields.map((f) => ({
        id: f.id,
        label: `${f.name} · ${f.cropCycles[0]?.crop.name || 'No crop'}`,
      }))
    : [];

  return (
    <main className="ix-work">
      <div className="ix-line" style={{ marginBottom: '0.6rem' }}>
        <h1>{overview && vet ? 'Veterinary AMU cockpit' : pageTitle[page] || 'Farm ledger'}</h1>
        <div className="flex flex-wrap gap-2 items-center">
          {farm && (
            <select
              aria-label="Active farm"
              value={farm.id}
              disabled={busy}
              style={{ width: 'auto', minWidth: '180px', marginTop: 0 }}
              onChange={(e) => {
                setId(e.target.value);
                setKind(null);
                setQuery('');
                setSaved(false);
                setError('');
              }}
            >
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {f.district}
                </option>
              ))}
            </select>
          )}
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => {
              setSaved(false);
              refresh();
            }}
          >
            <RefreshCw size={15} className={busy ? 'animate-spin' : ''} />{' '}
            Refresh
          </Button>
        </div>
      </div>

      {saved && (
        <div className="ix-card" role="status" style={{ background: '#e7f4ec', borderColor: '#b8dfc4' }}>
          <strong style={{ color: '#14492f' }}>{isDemo ? 'Sample record saved for this demo session.' : 'Record saved to PostgreSQL.'}</strong>
        </div>
      )}
      {error && (
        <div className="ix-card" role="alert" style={{ background: '#fdeceb', borderColor: '#f6c4c0' }}>
          <strong style={{ color: '#8f1c14' }}>{error}</strong>
        </div>
      )}
      {!overview && !busy && <div className="ix-page-summary">
        <div><span>{page==='fields'?'FIELD MANAGEMENT':page==='applications'?'CHEMICAL LEDGER':page==='livestock'?'ANIMAL STEWARDSHIP':page==='traceability'?'HARVEST EVIDENCE':page==='risk'?'EXPLORATORY ADVISORY':'FARM OPERATIONS'}</span><h2>{({farms:'Manage your agricultural holdings',fields:'Map and record your crop parcels',crops:'Track planting and harvest plans',applications:'Log inputs and monitor application history',livestock:'Manage herds and treatment records',calendar:'Track entered withdrawal intervals',traceability:'Follow every recorded harvest batch',risk:'Run record-based advisory checks',reports:'Inspect and export your farm records'} as Record<string,string>)[page]}</h2><p>{farm?farm.name+' · '+farm.district:'Register or gain access to a farm to begin.'}</p></div>
        <div className="ix-page-summary-metrics">{(page==='farms'?[['Holdings',farms.length],['Total area',farms.reduce((n,f)=>n+f.totalAreaHectares,0)+' ha']]:page==='fields'||page==='crops'?[['Parcels',farm?.fields.length||0],['Mapped coordinates',farm?.fields.filter(f=>f.latitude!=null&&f.longitude!=null).length||0]]:page==='applications'?[['Applications',totalApplications],['Crop parcels',farm?.fields.length||0]]:page==='livestock'||page==='calendar'?[['Herds',farm?.livestockUnits.length||0],['Treatments',totalTreatments]]:page==='traceability'?[['Batches',totalBatches],['Verified',farm?.fields.flatMap(f=>f.harvestBatches).filter(b=>b.status==='VERIFIED').length||0]]:[['Crop entries',totalApplications],['Treatment entries',totalTreatments]]).map(([label,value])=><div key={label}><b>{value}</b><small>{label}</small></div>)}</div>
      </div>}
      {!overview && !farm && !busy && !error && (
        <section className="ix-card">
          <p>
            {vet
              ? 'No assigned farms yet. Ask the farmer to grant access to your account email.'
              : 'Add your first farm to start recording field applications, livestock treatments and harvests.'}
          </p>
          {!vet && page!=='farms' && !overview && <Button onClick={()=>setCurrentRoute('farms')}>Open farm setup</Button>}
        </section>
      )}

      <div className="flex gap-2 flex-wrap" style={{ marginBlock: '0.85rem',display:overview?'none':undefined }}>
        {(pageActions[page] || []).map((k) => {
          if (
            (vet && k !== 'treatment') ||
            (k !== 'farm' && !farm) ||
            (k === 'treatment' && !farm?.livestockUnits.length) ||
            (['application', 'batch'].includes(k) && !farm?.fields.length)
          )
            return null;
          return (
            <Button
              key={k}
              disabled={busy}
              variant={kind === k || !farm ? 'primary' : 'outline'}
              onClick={() => {
                setSaved(false);
                setError('');
                setKind(k);
              }}
            >
              {actions[k]}
            </Button>
          );
        })}
      </div>

      {kind && (
        <section id="ix-entry-form" className="ix-card">
          <h2 style={{ marginBottom: '0.35rem' }}>{actions[kind]}</h2>
          <form key={kind} onSubmit={submit}>
            {fields(kind, farm)}
            <div style={{ display: 'flex', gap: '0.6rem', gridColumn: '1 / -1', marginTop: '0.35rem' }}>
              <Button disabled={busy} type="submit">
                Save record
              </Button>
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                onClick={() => {
                  setKind(null);
                  setError('');
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      )}

      {overview && <OperationsDashboard farm={farm} farms={farms} rows={rows} vet={vet} onNavigate={setCurrentRoute} onCreate={k=>{setKind(k);setError('');setSaved(false);setTimeout(()=>document.getElementById('ix-entry-form')?.scrollIntoView({behavior:'smooth',block:'center'}),50);}} alerts={alerts} loaded={!busy&&!error||farms.length>0} userName={user?.fullName||''} isDemo={isDemo}/>}

      {farm && !overview && (
        <>
          {showEstimate && <Estimate
            expanded
            key={farm.id}
            applications={applications}
            treatments={treatments}
            farmFields={farmFields}
            isVet={vet}
          />}
          {showEstimate && !applications.length && !treatments.length && <section className="ix-card"><h2>Advisory tools</h2><div className="ix-dash-tool-grid">{(!vet?[['Crop-model estimate','Explore a saved application with a synthetic-trained model.','applications'],['Harvest interval','Compare entered label interval with the application date.','applications'],['One Health scenario','Explore a hypothetical manure-to-parcel transfer.','livestock']]:[]).concat([['Antimicrobial usage','Compare a recorded treatment with a reference duration.','livestock']]).map(([title,description,route])=><article key={title} className="ix-dash-tool"><h3>{title}</h3><p>{description}</p><Button variant="outline" onClick={()=>setCurrentRoute(route)}>Open records</Button></article>)}</div></section>}

          <div
            className={overview ? "grid md:grid-cols-[1fr_2fr] gap-4 items-start" : "grid gap-4 items-start"}
            style={{ marginTop: '1rem' }}
          >
            {page==='fields' && <Suspense fallback={<p>Loading parcel map…</p>}><ParcelMap fields={farm.fields}/></Suspense>}
            {showAssets && <aside className="ix-card" style={{ margin: 0 }}>
              <h2 style={{ marginBottom: '0.75rem' }}>
                {vet ? 'Herds & flocks' : 'Fields & livestock'}
              </h2>
              {page === 'farms' && farms.map(f=><button key={f.id} className="ix-result w-full text-left" onClick={()=>setId(f.id)}><b>{f.name}</b><p>{f.district}, {f.state} · {f.totalAreaHectares} ha</p></button>)}
              {['dashboard','fields','crops'].includes(page) && farm.fields.map((f) => (
                <div key={f.id} className="ix-result" style={{ marginBlock: '0.5rem' }}>
                  <b>{f.name}</b>
                  <p style={{ margin: '0.15rem 0 0' }}>
                    {f.cropCycles[0]?.crop.name} · {f.areaHectares} ha
                    {page === 'crops' && <><br/>Planted: {f.cropCycles[0]?.plantingDate?.slice(0,10)||'Not recorded'} · Expected harvest: {f.cropCycles[0]?.expectedHarvestDate?.slice(0,10)||'Not recorded'}</>}
                  </p>
                </div>
              ))}
              {['dashboard','livestock'].includes(page) && farm.livestockUnits.map((u) => (
                <div key={u.id} className="ix-result" style={{ marginBlock: '0.5rem' }}>
                  <b>{u.name}</b>
                  <p style={{ margin: '0.15rem 0 0' }}>
                    {u.species.replace(/_/g, ' ')} × {u.headcount}
                  </p>
                </div>
              ))}
              {!farm.fields.length && !farm.livestockUnits.length && (
                <p>
                  {vet
                    ? 'The farmer has not added a herd yet.'
                    : 'Add a field or herd to unlock record entry.'}
                </p>
              )}
            </aside>}

            {showHistory && <section className="ix-card" style={{ margin: 0 }}>
              <div className="ix-line" style={{ marginBottom: '0.75rem' }}>
                <h2>{page==='reports'?'Exportable record history':page==='calendar'?'Recorded treatment & withdrawal dates':'Record history'}</h2>
                {page==='reports' && <Button variant="outline" onClick={download}>Download CSV</Button>}
                <span className="ix-mono-pill">{rows.length}</span>
              </div>
              <input
                type="search"
                aria-label="Search history"
                placeholder="Search products, fields, batches or dates"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ marginBottom: '0.75rem' }}
              />
              {!rows.length && <div className="ix-dash-empty"><Sprout size={28}/><b>No records yet</b><small>{page==='applications'?'Add a parcel, then log its crop protection or other chemical inputs.':page==='traceability'?'Record a harvest from a registered parcel to generate a QR passport.':page==='livestock'||page==='calendar'?'Create a herd or gain access, then record a treatment.':'Records appear here as they are saved.'}</small>{page==='applications'&&!farm?.fields.length&&<Button variant="outline" onClick={()=>setCurrentRoute('fields')}>Add a parcel</Button>}{page==='traceability'&&!farm?.fields.length&&<Button variant="outline" onClick={()=>setCurrentRoute('fields')}>Add a parcel</Button>}</div>}
              {page==='calendar' && farm.livestockUnits.flatMap(u=>u.treatments.map(t=><div className="ix-result" key={t.id}><b>{u.name} · {t.chemical.tradeName}</b><p>Recorded administration {t.startDate.slice(0,10)} · Entered interval ends {new Date(new Date(t.startDate).getTime()+t.withdrawalPeriodDays*86400000).toISOString().slice(0,10)}. Confirm with veterinarian.</p></div>))}
              {rows
                .filter((row) =>
                  Object.values(row)
                    .join(' ')
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((row, i) => {
                  const url =
                    location.origin +
                    '/?verify=' +
                    encodeURIComponent(row.code);
                  return (
                    <article
                      key={i}
                      style={{
                        borderTop: i === 0 ? 'none' : '1px solid #ecebe3',
                        paddingBlock: '0.95rem',
                      }}
                    >
                      <div className="ix-line">
                        <span className="ix-chip" data-tone={row.kind === 'Treatment' ? 'info' : 'ok'}>
                          {row.kind}
                        </span>
                        <small className="font-mono" style={{ color: '#516259' }}>
                          {row.date.slice(0, 10)}
                        </small>
                      </div>
                      <h3 style={{ marginTop: '0.45rem' }}>{row.title}</h3>
                      <p style={{ margin: '0.2rem 0 0' }}>{row.detail}</p>
                      {row.code && (
                        <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
                          <div style={{ padding: '0.45rem', background: '#fff', border: '1px solid #e2e0d7', borderRadius: '10px' }}>
                            <QRCodeSVG value={url} size={96} marginSize={2} />
                          </div>
                          <div>
                            <div className="ix-chip" style={{ marginBottom: '0.35rem' }}>
                              {(row.status || 'PENDING').replace(/_/g, ' ')}
                            </div>
                            <a
                              onClick={isDemo ? e=>{e.preventDefault();setCurrentRoute("verify-"+row.code)} : undefined}
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="block font-mono"
                              style={{ fontSize: '0.82rem' }}
                            >
                              Open public passport · {row.code}
                            </a>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
            </section>}
          </div>
        </>
      )}
    </main>
  );
}

export function BatchLookup({ code }: { code: string }) {
  const { setCurrentRoute, isDemo } = useApp();
  const apiClient = usePortalApi();
  const [batch, setBatch] = useState<Batch>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!(isDemo ? /^DEMO-[a-f0-9-]{36}$/ : /^IX-[a-f0-9-]{36}$/).test(code)) {
      setError('Unknown batch code. No verification available.');
      return;
    }
    apiClient
      .get<Batch>('/ledger/batch/' + encodeURIComponent(code))
      .then(setBatch)
      .catch((e) => setError(e.message));
  }, [code]);

  const tone =
    batch?.status === 'VERIFIED'
      ? 'ok'
      : batch?.status === 'REJECTED'
        ? 'danger'
        : batch?.status === 'HOLD'
          ? 'warn'
          : 'info';

  return (
    <div className="ix-passport-shell">
      <div className="ix-passport-card">
        <header className="ix-passport-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span className="ix-brand-icon" aria-hidden="true">
              <Sprout size={18} />
            </span>
            <div>
              <strong style={{ display: 'block', fontSize: '1.08rem', lineHeight: 1.15 }}>
                IndiaX Passport
              </strong>
              <span style={{ fontSize: '0.78rem', color: '#cfe8da' }}>
                {isDemo ? 'Sample passport · not public evidence' : 'Public harvest batch lookup'}
              </span>
            </div>
          </div>
          <ShieldCheck size={20} color="#d8f3dc" aria-hidden="true" />
        </header>

        <div className="ix-passport-body">
          {error ? (
            <div className="ix-intel-output" data-risk="HIGH" role="alert" style={{ marginTop: 0 }}>
              {error}
            </div>
          ) : batch ? (
            <>
              <div className="ix-line">
                <h1 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#11372b', margin: 0 }}>
                  {batch.cropCycle?.crop.name || 'Harvest batch'}
                </h1>
                <span className="ix-chip" data-tone={tone}>
                  {batch.status.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="ix-passport-meta">
                <div className="ix-passport-cell">
                  <span>Harvest date</span>
                  <strong className="font-mono">{batch.harvestDate.slice(0, 10)}</strong>
                </div>
                <div className="ix-passport-cell">
                  <span>Recorded quantity</span>
                  <strong>
                    {batch.quantity} {batch.quantityUnit}
                  </strong>
                </div>
                <div className="ix-passport-cell" style={{ gridColumn: '1 / -1' }}>
                  <span>Batch identifier</span>
                  <strong className="font-mono" style={{ fontSize: '0.82rem', wordBreak: 'break-all' }}>
                    {batch.batchCode}
                  </strong>
                </div>
              </div>

              <TraceabilityTimeline
                status={batch.status}
                labCount={batch.status === 'VERIFIED' || batch.status === 'UNDER_REVIEW' ? 1 : 0}
                batchCode={batch.batchCode}
              />

              <p style={{ fontSize: '0.82rem', color: '#516259', margin: 0 }}>
                Public lookup excludes account details, private review notes,
                and raw measurements. Verification applies only to recorded
                evidence and does not independently certify food safety.
              </p>
            </>
          ) : (
            <p style={{ color: '#516259' }}>Looking up batch record…</p>
          )}

          <Button onClick={() => setCurrentRoute('dashboard')}>
            Return to IndiaX
          </Button>
        </div>
      </div>
    </div>
  );
}
