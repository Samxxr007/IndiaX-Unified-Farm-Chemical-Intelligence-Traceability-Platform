import { useEffect, useState, FormEvent, useRef } from 'react';
import {
  Bell,
  FlaskConical,
  LogOut,
  Sprout,
  Users,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/Button';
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
const titles = {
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
  return (
    <details className="ix-card">
      <summary>
        <Users /> Farm team · {farm.members.length}
      </summary>
      <p>
        Assign approved specialists by email. Veterinarians see herds and
        treatments. Labs and reviewers see batches and lab reports.
      </p>
      <form onSubmit={form(send, { action: 'assign', farmId: farm.id })}>
        {field('email', 'Specialist email', 'email')}
        <Button>Grant access</Button>
      </form>
      {farm.members.map((m) => (
        <div key={m.id} className="ix-line">
          <span>
            {m.fullName} · {m.role}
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
  const batches = farm.batches || [];
  if (!batches.length) return <p>No harvests recorded for this farm.</p>;
  return (
    <>
      {batches
        .filter((b) =>
          [b.batchCode, b.crop, b.field, b.status]
            .join(' ')
            .toLowerCase()
            .includes(filter.toLowerCase()),
        )
        .map((b) => {
          const closed = ['VERIFIED', 'REJECTED'].includes(b.status);
          const allowed =
            b.labResults.length > 0 &&
            b.labResults.every((r) => r.result === 'WITHIN LIMIT');
          return (
            <article key={b.id} className="ix-card">
              <div className="ix-line">
                <h3>
                  {b.crop || 'Harvest'} · {b.field}
                </h3>
                <strong className="ix-chip">
                  {b.status.replace(/_/g, ' ')}
                </strong>
              </div>
              <p>
                {day(b.harvestDate)} · {b.quantity} {b.quantityUnit} ·{' '}
                <a
                  href={'/?verify=' + encodeURIComponent(b.batchCode)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {b.batchCode}
                </a>
              </p>
              {b.notes && <p>Reviewer note · {b.notes}</p>}
              {b.labResults.map((r, i) => (
                <div key={i} className="ix-result">
                  <b>
                    {r.chemical} · {r.measuredValue} mg/kg
                  </b>
                  <p>
                    {r.sampleCode} · {day(r.testDate)} · {r.laboratory} ·{' '}
                    {r.testMethod}
                  </p>
                  <strong>{r.result}</strong>
                  {r.limit != null && (
                    <p>
                      Current workspace limit · {r.limit} mg/kg · {r.source}
                    </p>
                  )}
                </div>
              ))}
              {!b.labResults.length && <p>Awaiting laboratory results</p>}
              {!closed && role === 'LABORATORY' && (
                <details>
                  <summary>
                    <FlaskConical /> Report measurement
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
                    <ShieldCheck /> Review evidence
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
function Administration({ data, send }: { data: Data; send: Submit }) {
  const [q, setQ] = useState('');
  return (
    <>
      <section className="ix-card">
        <h3>Account roles · {data.users.length}</h3>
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
        {data.users
          .filter((u) =>
            (u.fullName + ' ' + u.email)
              .toLowerCase()
              .includes(q.toLowerCase()),
          )
          .map((u) => (
            <div key={u.id} className="ix-line">
              <div>
                <b>{u.fullName}</b>
                <p>
                  {u.email} · {u.role}
                </p>
              </div>
              {u.role !== 'ADMIN' && !u._count.ownedFarms && (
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
      </section>
      <section className="ix-card">
        <h3>Residue limits</h3>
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
        {data.rules.map((r) => (
          <p key={r.id}>
            {r.commodity} · {r.chemical.activeIngredient} · {r.value} mg/kg ·{' '}
            {r.sourceReference}
          </p>
        ))}
      </section>
      <section className="ix-card">
        <h3>Recent activity</h3>
        {data.audit.map((a, i) => (
          <p key={i}>
            {new Date(a.timestamp).toLocaleString()} · {a.user?.fullName} ·{' '}
            {a.entityType || a.action}
          </p>
        ))}
      </section>
    </>
  );
}
export function Workspace({ children }: { children: React.ReactNode }) {
  const { user, logout } = useApp();
  const role = user.role;
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('Records');
  const [farmId, setFarmId] = useState('');
  const [filter, setFilter] = useState('');
  const latest = useRef(0);
  const ledger = role === 'FARMER' || role === 'VETERINARIAN';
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
    } catch (e) {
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
      setMessage('Changes saved.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const selected = data?.farms.find((f) => f.id === farmId) || data?.farms[0];
  const batches = data?.farms.flatMap((f) => f.batches || []) || [];
  const stats =
    role === 'ADMIN'
      ? [
          ['Accounts', data?.users?.length],
          ['Active rules', data?.rules?.length],
          ['Recent events', data?.audit?.length],
        ]
      : [
          ['Assigned farms', data?.farms.length],
          [
            'Awaiting results',
            batches.filter((b) => b.status === 'PENDING').length,
          ],
          [
            'In review',
            batches.filter((b) => b.status === 'UNDER_REVIEW').length,
          ],
          ['On hold', batches.filter((b) => b.status === 'HOLD').length],
        ];
  return (
    <div className="ix-shell">
      <header className="ix-head">
        <div>
          <Sprout size={24} />
          <b>IndiaX</b>
          <span>{titles[role]}</span>
          <button
            aria-label="Notifications"
            onClick={() => setTab(tab === 'Inbox' ? 'Records' : 'Inbox')}
          >
            <Bell size={17} /> {data?.alerts.length || 0}
          </button>
          <button aria-label="Sign out" onClick={logout}>
            <LogOut size={18} />
          </button>
        </div>
      </header>
      <nav className="ix-tabs">
        {[
          'Records',
          ...(role === 'FARMER' ? ['Team & batches'] : []),
          'Inbox',
        ].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              setMessage('');
              void load();
            }}
          >
            {t}
          </button>
        ))}
        <span>{user.fullName}</span>
      </nav>
      {error && (
        <div className="ix-error" role="alert">
          {error} <button onClick={load}>Retry</button>
        </div>
      )}
      {message && (
        <button className="ix-feedback" onClick={() => setMessage('')}>
          {message} ×
        </button>
      )}
      {ledger && tab === 'Records' ? (
        children
      ) : (
        <main className="ix-work">
          <div className="ix-line">
            <h1>
              {tab === 'Inbox'
                ? 'Notifications'
                : tab === 'Records'
                  ? titles[role]
                  : tab}
            </h1>
            <Button variant="outline" onClick={load}>
              Refresh
            </Button>
          </div>
          {!data ? (
            <p>Loading records…</p>
          ) : (
            <fieldset disabled={busy}>
              {tab === 'Inbox' ? (
                <>
                  {!data.alerts.length && <p>You’re all caught up.</p>}
                  {data.alerts.map((a) => (
                    <div key={a.id} className="ix-card">
                      <b>{a.title}</b>
                      <p>{a.message}</p>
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
                  <section className="ix-stats">
                    {stats.map(([l, v]) => (
                      <div key={l}>
                        <b>{v}</b>
                        {l}
                      </div>
                    ))}
                  </section>
                  {role === 'ADMIN' ? (
                    <Administration data={data} send={send} />
                  ) : !selected ? (
                    <p>
                      No farms yet. A farm owner can assign a specialist using
                      their account email.
                    </p>
                  ) : (
                    <>
                      <div className="ix-line">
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
                          placeholder="Find batch, field or status"
                          aria-label="Find batch"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        />
                      </div>
                      {role === 'FARMER' && (
                        <Access key={selected.id} farm={selected} send={send} />
                      )}
                      <Review
                        farm={selected}
                        role={role}
                        send={send}
                        filter={filter}
                      />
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
export function Estimate({
  applications,
}: {
  applications: { id: string; label: string; unit: string }[];
}) {
  const [answer, setAnswer] = useState('');
  const [pending, setPending] = useState(false);
  if (!applications.length) return null;
  return (
    <details className="ix-work ix-card">
      <summary>
        <Activity /> Explore crop risk
      </summary>
      <p>
        Experimental model trained on synthetic data. Use the same quantity unit
        and treated area as the selected record. Estimates do not determine
        harvest clearance or batch status.
      </p>
      <form
        onChange={() => setAnswer('')}
        onSubmit={form(async (body) => {
          setPending(true);
          setAnswer('');
          try {
            const r = await apiClient.post<{
              riskLevel: string;
              riskScore: number;
              days: number;
              frequency: number;
            }>('/estimate', body);
            setAnswer(
              r.riskLevel +
                ' · ' +
                r.riskScore +
                '/100 · ' +
                r.frequency +
                ' applications through this date · ' +
                r.days +
                ' days since selected record',
            );
          } catch (e) {
            setAnswer(e.message);
          } finally {
            setPending(false);
          }
        }, {})}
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
      <p aria-live="polite">{answer}</p>
    </details>
  );
}
