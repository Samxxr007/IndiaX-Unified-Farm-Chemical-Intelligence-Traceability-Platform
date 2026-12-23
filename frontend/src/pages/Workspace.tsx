import { useEffect, useState, FormEvent, useRef } from 'react';
import {
  Bell,
  ArrowUpRight, MapPin, QrCode, ClipboardList, Database, ChevronRight,
  Clock,
  FlaskConical,
  LogOut,
  RefreshCw,
  Sprout,
  Users,
  ShieldCheck,
  Activity,
  Stethoscope,
  Waypoints,
} from 'lucide-react';
import { usePortalApi } from '../api/portal';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/Button';
import { LiveAnalytics, ChartDatum } from '../components/workspace/LiveAnalytics';
import { MetricDeck } from '../components/workspace/OperationsDashboard';
import { TraceabilityTimeline } from '../components/workspace/TraceabilityTimeline';
import './workspace.css';

type User = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  _count?: { ownedFarms: number };
};
type Test = {
  chemical: string;
  sampleCode: string;
  laboratory: string;
  testMethod: string;
  testDate: string;
  measuredValue: number;
  result: string;
  limit?: number;
  source?: string;
};
type Batch = {
  id: string;
  batchCode: string;
  crop: string;
  field: string;
  status: string;
  quantity: number;
  quantityUnit: string;
  harvestDate: string;
  notes?: string;
  updatedAt: string;
  labResults: Test[];
};
type Farm = {
  name: string;
  id: string;
  district: string;
  members?: User[];
  batches?: Batch[];
};
type Data = {
  role: string;
  farms: Farm[];
  alerts: { id: string; title: string; message: string }[];
  users?: User[];
  rules?: {
    id: string;
    commodity: string;
    chemical: { activeIngredient: string };
    value: number;
    sourceReference: string;
  }[];
  audit?: {
    action: string;
    entityType: string;
    timestamp: string;
    user?: User;
  }[];
};

const titles: Record<string, string> = {
  ADMIN: 'Administration',
  LABORATORY: 'Laboratory',
  REGULATOR: 'Batch reviews',
  VETERINARIAN: 'Veterinary care',
  FARMER: 'Farm operations',
};

const roles = ['FARMER', 'VETERINARIAN', 'LABORATORY', 'REGULATOR'];
const day = (date: string) => date?.slice(0, 10);
type Action = Record<string, string>;
type Submit = (body: Action, form?: HTMLFormElement) => Promise<void>;

const statusTone = (status: string) => {
  if (status === 'VERIFIED' || status === 'WITHIN LIMIT') return 'ok';
  if (status === 'HOLD' || status === 'NO RULE') return 'warn';
  if (status === 'REJECTED' || status === 'EXCEEDS LIMIT') return 'danger';
  return 'info';
};

function field(
  name: string,
  label: string,
  type = 'text',
  choices?: string[],
  defaultValue?: string,
) {
  return (
    <label>
      {label}
      {choices ? (
        <select required name={name} defaultValue={defaultValue || ''}>
          <option disabled value="">
            Select…
          </option>
          {choices.map((value) => (
            <option key={value} value={value}>
              {value.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      ) : (
        <input
          required
          type={type}
          step={type === 'number' ? 'any' : undefined}
          min={type === 'number' && name !== 'temperature_c' ? 0 : undefined}
          maxLength={160}
          name={name}
        />
      )}
    </label>
  );
}

function form(send: Submit, params: Action) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = event.currentTarget;
    void send(
      { ...params, ...(Object.fromEntries(new FormData(target)) as Action) },
      target,
    );
  };
}

function Access({ farm, send }: { farm: Farm; send: Submit }) {
  const members = farm.members || [];
  return (
    <details className="ix-card">
      <summary>
        <Users size={18} /> Farm team · {members.length}
      </summary>
      <p>
        Assign approved specialists by email. Veterinarians see herds and
        treatments. Labs and reviewers see batches and lab reports.
      </p>
      <form onSubmit={form(send, { action: 'assign', farmId: farm.id })}>
        {field('email', 'Specialist email', 'email')}
        <Button>Grant access</Button>
      </form>
      {members.map((m) => (
        <div key={m.id} className="ix-line" style={{ marginTop: '0.85rem' }}>
          <span>
            <strong>{m.fullName}</strong>{' '}
            <span className="ix-chip" data-tone="info" style={{ marginLeft: '0.35rem' }}>
              {m.role}
            </span>
          </span>
          <Button
            variant="outline"
            onClick={() =>
              send({ action: 'remove', userId: m.id, farmId: farm.id })
            }
          >
            Revoke access
          </Button>
        </div>
      ))}
    </details>
  );
}

function Review({
  farm,
  role,
  send,
  filter,
}: {
  farm: Farm;
  role: string;
  send: Submit;
  filter: string;
}) {
  const {isDemo,setCurrentRoute}=useApp();
  const batches = farm.batches || [];
  if (!batches.length) {
    return (
      <section className="ix-card">
        <p>No harvests recorded for this farm yet.</p>
      </section>
    );
  }
  const filtered = batches.filter((b) =>
    [b.batchCode, b.crop, b.field, b.status]
      .join(' ')
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  if (!filtered.length) {
    return (
      <section className="ix-card">
        <p>No batches match “{filter}”.</p>
      </section>
    );
  }
  return (
    <>
      {filtered.map((b) => {
        const closed = ['VERIFIED', 'REJECTED'].includes(b.status);
        const allowed =
          b.labResults.length > 0 &&
          b.labResults.every((r) => r.result === 'WITHIN LIMIT');
        const hasExceedance = b.labResults.some(
          (r) => r.result === 'EXCEEDS LIMIT',
        );
        return (
          <article key={b.id} className="ix-card">
            <div className="ix-line">
              <h3>
                {b.crop || 'Harvest'} · {b.field}
              </h3>
              <strong className="ix-chip" data-tone={statusTone(b.status)}>
                {b.status.replace(/_/g, ' ')}
              </strong>
            </div>
            <p>
              {day(b.harvestDate)} · {b.quantity} {b.quantityUnit} ·{' '}
              <a
                className="font-mono"
                href={'/?verify=' + encodeURIComponent(b.batchCode)}
                onClick={isDemo?e=>{e.preventDefault();setCurrentRoute('verify-'+b.batchCode)}:undefined}
                target="_blank"
                rel="noreferrer"
              >
                {b.batchCode}
              </a>
            </p>

            <TraceabilityTimeline
              status={b.status}
              labCount={b.labResults.length}
              hasExceedance={hasExceedance}
              batchCode={b.batchCode}
            />

            {b.notes && (
              <p>
                <strong>Reviewer note:</strong> {b.notes}
              </p>
            )}
            {b.labResults.map((r, i) => (
              <div key={i} className="ix-result">
                <div className="ix-result-head">
                  <b>
                    {r.chemical} · {r.measuredValue} mg/kg
                  </b>
                  <span className="ix-chip" data-tone={statusTone(r.result)}>
                    {r.result}
                  </span>
                </div>
                <p>
                  <span className="font-mono">{r.sampleCode}</span> ·{' '}
                  {day(r.testDate)} · {r.laboratory} · {r.testMethod}
                </p>
                {r.limit != null && (
                  <p>
                    Workspace limit: {r.limit} mg/kg · {r.source}
                  </p>
                )}
              </div>
            ))}
            {!b.labResults.length && <p>Awaiting laboratory results.</p>}

            {!closed && role === 'LABORATORY' && (
              <details>
                <summary>
                  <FlaskConical size={17} /> Report measurement
                </summary>
                <form onSubmit={form(send, { action: 'lab', batchId: b.id })}>
                  {field('sampleCode', 'Sample ID')}
                  {field('chemical', 'Analyte')}
                  {field('measurement', 'Measurement (mg/kg)', 'number')}
                  {field('method', 'Test method')}
                  {field('testDate', 'Test date', 'date')}
                  <Button>Submit report</Button>
                </form>
              </details>
            )}
            {!closed && role === 'REGULATOR' && (
              <details>
                <summary>
                  <ShieldCheck size={17} /> Review evidence
                </summary>
                <p>
                  Verification closes the batch. It applies only to reported
                  measurements against configured limits. Missing rules or
                  readings above a limit block verification.
                </p>
                <form
                  key={b.updatedAt}
                  onSubmit={form(send, {
                    action: 'decision',
                    batchId: b.id,
                    version: b.updatedAt,
                  })}
                >
                  {field(
                    'outcome',
                    'Decision',
                    'text',
                    allowed
                      ? ['VERIFIED', 'HOLD', 'REJECTED']
                      : ['HOLD', 'REJECTED'],
                  )}
                  {field('reason', 'Reason')}
                  <Button>Record decision</Button>
                </form>
              </details>
            )}
          </article>
        );
      })}
    </>
  );
}

function Administration({ data, send, page }: { data: Data; send: Submit; page: string }) {
  const [q, setQ] = useState('');
  const users = data.users || [];
  const rules = data.rules || [];
  const audit = data.audit || [];

  const roleChartData: ChartDatum[] = [
    { name: 'Farmers', value: users.filter((u) => u.role === 'FARMER').length, color: '#1b4d3e' },
    { name: 'Vets', value: users.filter((u) => u.role === 'VETERINARIAN').length, color: '#2d6a4f' },
    { name: 'Labs', value: users.filter((u) => u.role === 'LABORATORY').length, color: '#1d70b8' },
    { name: 'Regulators', value: users.filter((u) => u.role === 'REGULATOR').length, color: '#b45309' },
    { name: 'Admins', value: users.filter((u) => u.role === 'ADMIN').length, color: '#516259' },
  ].filter((d) => d.value > 0);

  return (
    <>
      {page==="dashboard" && <LiveAnalytics
        title="Accounts by role"
        subtitle="Live directory breakdown across registered workspaces"
        data={roleChartData}
      />}

      {["dashboard","accounts"].includes(page) && <section className="ix-card">
        <h3>Account roles · {users.length}</h3>
        <p>
          Verify identity before granting a role. A role change removes previous
          farm assignments. Administrative roles require operator access.
        </p>
        <input
          type="search"
          placeholder="Find a name or email"
          aria-label="Search accounts"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {users
          .filter((u) =>
            (u.fullName + ' ' + u.email)
              .toLowerCase()
              .includes(q.toLowerCase()),
          )
          .map((u) => (
            <div key={u.id} className="ix-line" style={{ marginTop: '0.85rem' }}>
              <div>
                <b>{u.fullName}</b>
                <p>
                  {u.email} · <span className="ix-mono-pill">{u.role}</span>
                </p>
              </div>
              {u.role !== 'ADMIN' && !u._count?.ownedFarms && (
                <form
                  key={u.role}
                  onSubmit={form(send, { action: 'role', userId: u.id })}
                >
                  {field(
                    'role',
                    'New role',
                    'text',
                    roles.filter((r) => r !== u.role),
                  )}
                  <Button variant="outline">Assign role</Button>
                </form>
              )}
            </div>
          ))}
      </section>}

      {["dashboard","rules"].includes(page) && <section className="ix-card">
        <h3>Residue limits · {rules.length}</h3>
        <p>
          Use a checked source for each crop and analyte. A new entry replaces
          the active limit for that pair.
        </p>
        <form onSubmit={form(send, { action: 'rule' })}>
          {field('crop', 'Crop')}
          {field('chemical', 'Analyte')}
          {field('category', 'Category', 'text', [
            'INSECTICIDE',
            'FUNGICIDE',
            'HERBICIDE',
            'FERTILIZER',
            'BIO_PESTICIDE',
            'VETERINARY_DRUG',
            'GROWTH_REGULATOR',
          ])}
          {field('limit', 'Limit (mg/kg)', 'number')}
          {field('source', 'Source and version')}
          <Button>Publish limit</Button>
        </form>
        {rules.length > 0 && (
          <div style={{ marginTop: '1rem' }}>
            {rules.map((r) => (
              <div key={r.id} className="ix-result">
                <div className="ix-result-head">
                  <b>
                    {r.commodity} · {r.chemical.activeIngredient}
                  </b>
                  <span className="ix-mono-pill">{r.value} mg/kg</span>
                </div>
                <p>{r.sourceReference}</p>
              </div>
            ))}
          </div>
        )}
      </section>}

      {["dashboard","audit"].includes(page) && <section className="ix-card">
        <h3>Recent activity</h3>
        {!audit.length && <p>No audit events recorded yet.</p>}
        {audit.map((a, i) => (
          <div key={i} className="ix-line" style={{ paddingBlock: '0.5rem' }}>
            <span>
              <strong>{a.user?.fullName || 'System'}</strong> ·{' '}
              {a.entityType || a.action}
            </span>
            <span className="font-mono" style={{ fontSize: '0.76rem', color: '#516259' }}>
              {new Date(a.timestamp).toLocaleString()}
            </span>
          </div>
        ))}
      </section>}
    </>
  );
}

export function Workspace({ page = 'dashboard',selectedFarmId='',onFarmChange }: { page?: string;selectedFarmId?:string;onFarmChange?:(id:string)=>void }) {
  const { user, isDemo, setCurrentRoute } = useApp();
  const apiClient = usePortalApi();

  const role = user?.role || 'FARMER';
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const tab = page === 'inbox' ? 'Inbox' : page === 'team' ? 'Team & batches' : 'Records';
  const [farmId, setLocalFarmId] = useState(selectedFarmId);
  const setFarmId=(id:string)=>{setLocalFarmId(id);onFarmChange?.(id);};
  const [filter, setFilter] = useState('');
  const latest = useRef(0);


  async function load() {
    const version = ++latest.current;
    try {
      const result = await apiClient.get<Data>('/workspace');
      if (version !== latest.current) return;
      if (result.role !== role) {
        window.location.reload();
        return;
      }
      setData(result);
      setError('');
    } catch (e: any) {
      if (version === latest.current) setError(e.message);
    }
  }

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    return () => {
      clearInterval(timer);
      latest.current++;
    };
  }, []);

  const send: Submit = async (body, target) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await apiClient.post('/workspace', body);
      target?.reset();
      setMessage(isDemo ? 'Changes saved for this demo session.' : 'Changes saved.');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const selected = data?.farms.find((f) => f.id === farmId) || data?.farms[0];
  const batches = data?.farms.flatMap((f) => f.batches || []) || [];
  function exportEvidence(){
    const rows=[['Farm','Batch','Crop','Status','Sample','Analyte','Measured mg/kg','Comparison','Source'],...(data?.farms||[]).flatMap(f=>(f.batches||[]).flatMap(b=>b.labResults.length?b.labResults.map(r=>[f.name,b.batchCode,b.crop,b.status,r.sampleCode,r.chemical,r.measuredValue,r.result,r.source||'']):[[f.name,b.batchCode,b.crop,b.status,'','','','','']]))];
    const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='indiax-evidence.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  const batchChartData: ChartDatum[] = [
    { name: 'Pending', value: batches.filter((b) => b.status === 'PENDING').length, color: '#1d70b8' },
    { name: 'In review', value: batches.filter((b) => b.status === 'UNDER_REVIEW').length, color: '#5b8fb9' },
    { name: 'On hold', value: batches.filter((b) => b.status === 'HOLD').length, color: '#d97706' },
    { name: 'Verified', value: batches.filter((b) => b.status === 'VERIFIED').length, color: '#1f7a44' },
    { name: 'Rejected', value: batches.filter((b) => b.status === 'REJECTED').length, color: '#b42318' },
  ];

  return (
    <div>
      {error && (
        <div className="ix-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load} style={{ textDecoration: 'underline', fontWeight: 700 }}>
            Retry
          </button>
        </div>
      )}
      {message && (
        <button type="button" className="ix-feedback" onClick={() => setMessage('')}>
          {message} · Dismiss
        </button>
      )}

      {(
        <main className="ix-work">
          <div className="ix-line" style={{ marginBottom: '0.6rem' }}>
            <h1>
              {tab === 'Inbox'
                ? 'Notifications'
                : tab === 'Records'
                  ? ({rules:'Residue limit registry',accounts:'Account roles',audit:'System audit ledger',lab:'Laboratory reports',traceability:'Harvest batch queue',reviews:'Batch reviews',farms:'Assigned farms',reports:'Evidence reports'}[page] || titles[role])
                  : tab}
            </h1>
            {page==="reports" && data && <Button variant="outline" onClick={exportEvidence}>Download evidence CSV</Button>}
            <Button variant="outline" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </Button>
          </div>
          {!data ? (
            <section className="ix-card">
              <p>Loading records…</p>
            </section>
          ) : (
            <fieldset disabled={busy}>
              {tab === 'Inbox' ? (
                <>
                  {!data.alerts.length && (
                    <section className="ix-card">
                      <p>You’re all caught up. Alerts update every 30 seconds.</p>
                    </section>
                  )}
                  {data.alerts.map((a) => (
                    <div key={a.id} className="ix-card ix-line">
                      <div>
                        <b>{a.title}</b>
                        <p>{a.message}</p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() =>
                          send({ action: 'read', notificationId: a.id })
                        }
                      >
                        Mark read
                      </Button>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  {page === "dashboard" && <div className="ix-dashboard" style={{marginBottom:16}}>
                    <section className="ix-dash-welcome"><div><span className="ix-dash-eyebrow">{isDemo?'Sample workspace':'Authenticated workspace'}</span><h2>Welcome, {user?.fullName?.split(' ')[0]||'there'}.</h2><p>{role==='ADMIN'?'Manage accounts, sourced regulatory rules and audit records.':role==='LABORATORY'?'Report measurements against assigned harvest batches.':'Review reported evidence and manage harvest decisions.'}</p></div><div className="ix-dash-welcome-right"><button type="button" className="ix-dash-primary" onClick={()=>setCurrentRoute(role==='ADMIN'?'accounts':role==='LABORATORY'?'lab':'reviews')}>Open {role==='ADMIN'?'accounts':'work queue'} <ArrowUpRight size={15}/></button></div></section>
                    <MetricDeck metrics={(role==='ADMIN'?[['Accounts',data.users?.length||0,'Registered users',Users,'#316f52'],['Active rules',data.rules?.length||0,'Sourced published limits',Database,'#447b91'],['Recent audit events',data.audit?.length||0,'Latest returned events',ClipboardList,'#a57a35'],['Unread notifications',data.alerts.length,'Account notifications',Bell,'#528054']]:[['Assigned farms',data.farms.length,'Shared by authorized farm owners',MapPin,'#316f52'],['Awaiting results',batches.filter(b=>b.status==='PENDING').length,'Pending lab evidence',FlaskConical,'#a57a35'],['In review',batches.filter(b=>b.status==='UNDER_REVIEW').length,'Reported evidence',ClipboardList,'#447b91'],['Verified',batches.filter(b=>b.status==='VERIFIED').length,'Closed recorded reviews',ShieldCheck,'#528054']]).map(([label,value,detail,icon,color])=>({label:String(label),value:Number(value),detail:String(detail),icon:icon as typeof Users,route:'dashboard',color:String(color)}))}/>
                    <div className="ix-dash-quick">{(role==='ADMIN'?[['Account roles','Manage role assignment','accounts',Users],['Residue limits','Publish sourced rules','rules',Database],['Audit ledger','Inspect recent events','audit',ClipboardList]]:role==='LABORATORY'?[['Report measurements','Record lab evidence','lab',FlaskConical],['Harvest queue','Find assigned batches','traceability',QrCode],['Residue limits','Inspect published limits','rules',Database]]:[['Review evidence','Make batch decisions','reviews',ShieldCheck],['Assigned farms','View monitored holdings','farms',MapPin],['Residue limits','Inspect published limits','rules',Database]]).map(([label,desc,route,Icon])=>{const I=Icon as typeof Users;return <button type="button" key={String(route)} onClick={()=>setCurrentRoute(String(route))}><span className="ix-dash-icon"><I size={19}/></span><span><b>{String(label)}</b><small>{String(desc)}</small></span><ChevronRight size={15}/></button>;})}</div>
                    {role!=='ADMIN'&&!data.farms.length&&<section className="ix-dash-card"><div className="ix-dash-card-head"><div><h2>Get connected to a farm</h2><p>Assignments are controlled by the farm owner.</p></div></div><div className="ix-dash-tool-grid"><article className="ix-dash-tool"><h3>Share your account email</h3><p>{user?.email}</p><Button variant="outline" onClick={()=>navigator.clipboard.writeText(user?.email||'').then(()=>setMessage('Email copied.')).catch(()=>setError('Could not copy email.'))}>Copy email</Button></article><article className="ix-dash-tool"><h3>Check assignments</h3><p>After a farmer grants access, refresh the workspace to view records.</p><Button variant="outline" onClick={load}>Refresh assignments</Button></article></div></section>}
                  </div>}

                  {role === 'ADMIN' ? (
                    <Administration data={data} send={send} page={page} />
                  ) : page === 'rules' ? (
                    <section className="ix-card"><h2>Sourced residue limits</h2>{!data.rules?.length && <p>No published limits yet. Contact the administrator for a sourced rule.</p>}{data.rules?.map(r=><div key={r.id} className="ix-result"><b>{r.commodity} · {r.chemical.activeIngredient}</b><p>{r.value} mg/kg · {r.sourceReference}</p></div>)}</section>
                  ) : page === 'farms' ? (
                    <section className="ix-card"><h2>Assigned farms</h2>{data.farms.length===0 && <p>No assigned farms.</p>}{data.farms.map(f=><div className="ix-result" key={f.id}><b>{f.name}</b><p>{f.district} · {f.batches?.length||0} recorded batches</p></div>)}</section>
                  ) : !selected ? (
                    <section className="ix-card">
                      <p>
                        No farms yet. A farm owner can assign a specialist using
                        their account email.
                      </p>
                    </section>
                  ) : (
                    <>
                      {page === "dashboard" && <LiveAnalytics
                        title="Batch status overview"
                        subtitle="Live harvest pipeline across your assigned farms"
                        data={batchChartData}
                        emptyText="Record a harvest batch to see status distribution."
                      />}

                      <div className="ix-line" style={{ marginTop: '1.2rem' }}>
                        <label>
                          Farm
                          <select
                            value={selected.id}
                            onChange={(e) => {
                              setFarmId(e.target.value);
                              setFilter('');
                            }}
                          >
                            {data.farms.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} · {f.district}
                              </option>
                            ))}
                          </select>
                        </label>
                        <input
                          type="search"
                          placeholder="Find batch, field or status"
                          aria-label="Find batch"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        />
                      </div>

                      {role === 'FARMER' && page === 'team' && (
                        <Access key={selected.id} farm={selected} send={send} />
                      )}
                      {page !== "team" && <Review
                        farm={selected}
                        role={role}
                        send={send}
                        filter={filter}
                      />}
                    </>
                  )}
                </>
              )}
            </fieldset>
          )}
        </main>
      )}
    </div>
  );
}

/* ── Unified Advisory Intelligence Suite (4 live owner-scoped endpoints) ───── */
type IntelTab = 'pesticide' | 'phi' | 'amr' | 'onehealth';

export function Estimate({
  applications,
  treatments = [],
  farmFields = [],
  isVet = false,
  expanded = false,
}: {
  applications: { id: string; label: string; unit: string }[];
  treatments?: { id: string; label: string }[];
  farmFields?: { id: string; label: string }[];
  isVet?: boolean;
  expanded?: boolean;
}) {
  const apiClient = usePortalApi();
  const availableTabs: { id: IntelTab; label: string; Icon: React.ElementType }[] = [
    ...(!isVet && applications.length
      ? [
          { id: 'pesticide' as IntelTab, label: 'Crop risk', Icon: Activity },
          { id: 'phi' as IntelTab, label: 'PHI interval', Icon: Clock },
        ]
      : []),
    ...(treatments.length
      ? [{ id: 'amr' as IntelTab, label: 'Vet AMU check', Icon: Stethoscope }]
      : []),
    ...(!isVet && treatments.length && farmFields.length
      ? [{ id: 'onehealth' as IntelTab, label: 'One Health', Icon: Waypoints }]
      : []),
  ];

  const [active, setActive] = useState<IntelTab>(availableTabs[0]?.id ?? 'pesticide');
  const [result, setResult] = useState<{
    risk?: string;
    title: string;
    detail: string;
    badge?: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  if (!availableTabs.length) return null;

  const currentTab = availableTabs.some((t) => t.id === active)
    ? active
    : availableTabs[0].id;

  const runEstimate = async (endpoint: string, body: Action, format: (r: any) => {
    risk?: string;
    title: string;
    detail: string;
    badge?: string;
  }) => {
    setPending(true);
    setError('');
    setResult(null);
    try {
      const r = await apiClient.post<any>(endpoint, body);
      setResult(format(r));
    } catch (e: any) {
      setError(e.message || 'Advisory request failed.');
    } finally {
      setPending(false);
    }
  };

  return (
    <details className="ix-card" open={expanded || undefined}>
      <summary>
        <Activity size={18} /> Operational intelligence &amp; advisory tools
      </summary>
      <p>
        Experimental crop model and record-based advisory checks. Results never change harvest clearance or batch
        verification status.
      </p>

      <div className="ix-intel-tabs" role="tablist" aria-label="Intelligence tools">
        {availableTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="ix-intel-tab"
            aria-pressed={currentTab === id}
            disabled={pending}
            onClick={() => {
              setActive(id);
              setResult(null);
              setError('');
            }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {currentTab === 'pesticide' && (
        <form
          onChange={() => {
            setResult(null);
            setError('');
          }}
          onSubmit={form(
            (body) =>
              runEstimate('/estimate', body, (r) => ({
                risk: r.riskLevel,
                title: `${r.riskLevel} pesticide risk · ${r.riskScore}/100`,
                detail: `${r.frequency} application(s) through this date · ${r.days} day(s) since selected record.`,
                badge: 'Synthetic RF model',
              })),
            {},
          )}
        >
          <label>
            Application
            <select required name="applicationId">
              {applications.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {field('soil_type', 'Soil', 'text', [
            'Black Clay',
            'Red Loamy',
            'Alluvial',
            'Sandy Loam',
            'Laterite',
          ])}
          {field('chemical_class', 'Chemical class', 'text', [
            'Diamide',
            'Strobilurin/Triazole',
            'Neonicotinoid',
            'Botanical',
            'Organophosphate',
            'Organochlorine',
            'Dithiocarbamate',
            'Avermectin',
            'Triazole',
          ])}
          <label>
            Restricted in scenario?
            <select name="is_banned" required defaultValue="">
              <option value="" disabled>
                Select…
              </option>
              <option value="0">No</option>
              <option value="1">Yes</option>
            </select>
          </label>
          {field('recommended_dose', 'Label quantity for this area', 'number')}
          {field('temperature_c', 'Temperature (°C)', 'number')}
          {field('humidity_pct', 'Humidity (%)', 'number')}
          {field('rainfall_mm', 'Rainfall (mm)', 'number')}
          {field('phi_days_required', 'Label interval (days)', 'number')}
          <Button isLoading={pending}>Estimate risk</Button>
        </form>
      )}

      {currentTab === 'phi' && (
        <form
          onChange={() => {
            setResult(null);
            setError('');
          }}
          onSubmit={form(
            (body) =>
              runEstimate('/estimate/harvest-safety', body, (r) => ({
                title: r.intervalElapsed
                  ? `Pre-harvest interval elapsed (${r.daysElapsed}d / ${r.phiRequiredDays}d)`
                  : `Entered interval has ${r.daysRemaining} day(s) remaining (${r.daysElapsed}d / ${r.phiRequiredDays}d)`,
                detail: r.explanation,
                badge: 'Rule check',
              })),
            {},
          )}
        >
          <label>
            Application
            <select required name="applicationId">
              {applications.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {field('phi_days_required', 'Product label PHI (days)', 'number')}
          <Button isLoading={pending}>Check harvest interval</Button>
        </form>
      )}

      {currentTab === 'amr' && (
        <form
          onChange={() => {
            setResult(null);
            setError('');
          }}
          onSubmit={form(
            (body) =>
              runEstimate('/estimate/amr-risk', body, (r) => ({
                title: r.reviewNeeded ? 'Review entered treatment details' : 'Reference duration comparison',
                detail: (r.reasons || []).join(' '),
                badge: `${r.whoCiaClassification} · User-entered category`,
              })),
            {},
          )}
        >
          <label>
            Treatment record
            <select required name="treatmentId">
              {treatments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          {field('who_cia_category', 'WHO CIA category', 'text', [
            'HPCIA',
            'CIA',
            'HIA',
            'IA',
            'UNKNOWN',
          ])}
          {field('duration_days', 'Actual course (days)', 'number')}
          {field('standard_duration_days', 'Reference course (days)', 'number')}
          <Button isLoading={pending}>Run AMU check</Button>
        </form>
      )}

      {currentTab === 'onehealth' && (
        <form
          onChange={() => {
            setResult(null);
            setError('');
          }}
          onSubmit={form(
            (body) =>
              runEstimate('/estimate/one-health', body, (r) => ({
                title: 'Hypothetical transfer pathway',
                detail: `${r.alert} ${r.mitigation || ''}`.trim(),
                badge: 'Scenario only',
              })),
            {},
          )}
        >
          <label>
            Source herd treatment
            <select required name="treatmentId">
              {treatments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target crop field
            <select required name="fieldId">
              {farmFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          {field('composting_buffer_days', 'Composting buffer (days)', 'number')}
          <Button isLoading={pending}>Assess transfer risk</Button>
        </form>
      )}

      {error && (
        <div className="ix-intel-output" data-risk="HIGH" role="alert">
          {error}
        </div>
      )}
      {result && (
        <div
          className="ix-intel-output"
          data-risk={result.risk || 'LOW'}
          aria-live="polite"
        >
          <div className="ix-intel-output-head">
            <strong>{result.title}</strong>
            {result.badge && <span className="ix-mono-pill">{result.badge}</span>}
          </div>
          <p style={{ margin: 0, color: 'inherit' }}>{result.detail}</p>
        </div>
      )}
    </details>
  );
}
