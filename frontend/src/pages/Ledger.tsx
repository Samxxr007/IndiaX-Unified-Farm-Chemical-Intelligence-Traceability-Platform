import { Estimate } from './Workspace';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw } from 'lucide-react';
import { apiClient } from '../api/client';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/Button';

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
type Farm = {
  id: string;
  name: string;
  district: string;
  state: string;
  totalAreaHectares: number;
  fields: {
    id: string;
    name: string;
    areaHectares: number;
    cropCycles: { crop: { name: string } }[];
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
type Kind = keyof typeof actions;
const style =
  'block w-full min-w-0 rounded-lg border border-stone-300 bg-white p-2.5 mt-1 text-sm text-stone-900';
const panel = 'rounded-2xl bg-white border border-stone-200 p-5 shadow-sm';
function input(name: string, label: string, type = 'text') {
  return (
    <label>
      {label}
      <input
        required
        className={style}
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
      <select required name={name} className={style} defaultValue="">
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
      ? choose('unitId', 'Herd or flock', f.livestockUnits)
      : choose('fieldId', 'Field', f.fields);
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
          <p>
            Record one administration per entry. Check withdrawal instructions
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
        title: a.chemical.tradeName,
        detail: [
          field.name,
          a.chemical.activeIngredient,
          a.applicationMethod,
          a.quantity + ' ' + a.quantityUnit,
        ].join(' · '),
        code: '',
      })),
      ...field.harvestBatches.map((b) => ({
        date: b.harvestDate,
        title: 'Harvest · ' + field.name,
        detail: b.quantity + ' kg · ' + b.status,
        code: b.batchCode,
      })),
    ]),
    ...f.livestockUnits.flatMap((u) =>
      u.treatments.map((t) => ({
        date: t.startDate,
        title: t.chemical.tradeName,
        detail: [
          u.name,
          t.chemical.activeIngredient,
          t.diagnosis,
          t.route,
          t.dose + ' ' + t.doseUnit,
          t.withdrawalPeriodDays + ' days withdrawal',
        ].join(' · '),
        code: '',
      })),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
export function Ledger() {
  const { user } = useApp();
  const vet = user.role === 'VETERINARIAN';
  const [farms, setFarms] = useState<Farm[]>([]);
  const [id, setId] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState(false);
  const farm = farms.find((f) => f.id === id) ?? farms[0];
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setFarms(await apiClient.get<Farm[]>('/ledger'));
    } catch (e) {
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
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const rows = farm ? events(farm) : [];
  return (
    <div className="min-h-screen bg-[#faf8f3] text-[#183e32]">
      <main className="mx-auto max-w-6xl p-5 py-8 space-y-5">
        <div className="flex flex-wrap gap-3 items-center">
          <h1 className="text-3xl font-semibold mr-auto">
            {vet ? 'Herd treatments' : 'Farm ledger'}
          </h1>
          {farm && (
            <select
              aria-label="Active farm"
              className={style + ' !w-auto max-w-full'}
              value={farm.id}
              disabled={busy}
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
            <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{' '}
            Refresh
          </Button>
        </div>
        {saved && <p role="status">Record saved.</p>}
        {error && (
          <p className="text-red-700" role="alert">
            {error}
          </p>
        )}
        {!farm && !busy && !error && (
          <p>
            {vet
              ? 'No assigned farms. Ask the farmer to grant access to your account email.'
              : 'Add your first farm to start recording field applications, livestock treatments and harvests.'}
          </p>
        )}
        {farm && (
          <section className="bg-[#205745] rounded-2xl text-white p-6">
            <p>
              {farm.district}, {farm.state} · {farm.totalAreaHectares} ha
            </p>
            <div className="grid grid-cols-3 gap-3 mt-5">
              {[
                vet
                  ? [
                      farm.livestockUnits.reduce((n, u) => n + u.headcount, 0),
                      'Animals',
                    ]
                  : [farm.fields.length, 'Fields'],
                [farm.livestockUnits.length, 'Herds & flocks'],
                [rows.length, 'Records'],
              ].map(([v, l]) => (
                <div key={l}>
                  <strong className="text-3xl block">{v}</strong>
                  {l}
                </div>
              ))}
            </div>
          </section>
        )}
        <div className="flex gap-2 flex-wrap">
          {(Object.keys(actions) as Kind[]).map((k) => {
            if (
              (vet && k !== 'treatment') ||
              (k !== 'farm' && !farm) ||
              (k === 'treatment' && !farm.livestockUnits.length) ||
              (['application', 'batch'].includes(k) && !farm.fields.length)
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
        {farm && !vet && (
          <Estimate
            key={farm.id}
            applications={farm.fields.flatMap((f) =>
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
            )}
          />
        )}
        {kind && (
          <form key={kind} className={panel} onSubmit={submit}>
            <h2 className="text-xl font-semibold">{actions[kind]}</h2>
            <fieldset
              disabled={busy}
              className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 my-5 text-sm"
            >
              {fields(kind, farm)}
            </fieldset>
            <Button disabled={busy} type="submit">
              Save record
            </Button>{' '}
            <Button
              type="button"
              disabled={busy}
              variant="ghost"
              onClick={() => {
                setKind(null);
                setError('');
              }}
            >
              Cancel
            </Button>
          </form>
        )}
        {farm && (
          <div className="grid md:grid-cols-[1fr_2fr] gap-5 items-start break-words">
            <aside className={panel + ' min-w-0 space-y-3'}>
              <h2 className="font-semibold text-lg">
                {vet ? 'Herds & flocks' : 'Fields & livestock'}
              </h2>
              {farm.fields.map((f) => (
                <p key={f.id}>
                  {f.name} · {f.cropCycles[0]?.crop.name} · {f.areaHectares} ha
                </p>
              ))}
              {farm.livestockUnits.map((u) => (
                <p key={u.id}>
                  {u.name} · {u.species} × {u.headcount}
                </p>
              ))}
              {!farm.fields.length && !farm.livestockUnits.length && (
                <p>
                  {vet
                    ? 'The farmer has not added a herd yet.'
                    : 'Add a field or herd to unlock record entry.'}
                </p>
              )}
            </aside>
            <section className={panel + ' min-w-0'}>
              <h2 className="font-semibold text-lg">Record history</h2>
              <input
                type="search"
                aria-label="Search history"
                placeholder="Search records"
                className={style + ' mb-4'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {!rows.length && <p>No records yet.</p>}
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
                    <article key={i} className="border-t py-4">
                      <small>{row.date.slice(0, 10)}</small>
                      <h3 className="font-bold">{row.title}</h3>
                      <p className="text-sm text-stone-600">{row.detail}</p>
                      {row.code && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="block underline text-sm mt-2 break-all"
                        >
                          <QRCodeSVG value={url} size={128} marginSize={4} />
                          Public batch · {row.code}
                        </a>
                      )}
                    </article>
                  );
                })}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export function BatchLookup({ code }: { code: string }) {
  const { setCurrentRoute } = useApp();
  const [batch, setBatch] = useState<Batch>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!/^IX-[a-f0-9-]{36}$/.test(code)) {
      setError('Unknown batch code. No verification available.');
      return;
    }
    apiClient
      .get<Batch>('/ledger/batch/' + encodeURIComponent(code))
      .then(setBatch)
      .catch((e) => setError(e.message));
  }, [code]);
  return (
    <main className="mx-auto max-w-lg p-6 mt-12 space-y-4">
      <h1 className="text-2xl font-bold">IndiaX · Batch lookup</h1>
      {error ? (
        <p role="alert">{error}</p>
      ) : batch ? (
        <article className={panel + ' space-y-3 break-words'}>
          <h2 className="text-xl font-semibold">
            {batch.cropCycle?.crop.name} · {batch.status}
          </h2>
          <p>{batch.batchCode}</p>
          <p>
            Harvested {batch.harvestDate.slice(0, 10)} · {batch.quantity}{' '}
            {batch.quantityUnit}
          </p>
          <p>Farmer-reported record. This page does not certify food safety.</p>
        </article>
      ) : (
        <p>Looking up batch…</p>
      )}
      <Button onClick={() => setCurrentRoute('dashboard')}>
        Return to IndiaX
      </Button>
    </main>
  );
}
