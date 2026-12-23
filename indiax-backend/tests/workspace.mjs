import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const root = 'http://127.0.0.1:5000/api/v1';
async function call(path, token, body, status = 200) {
  const res = await fetch(root + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  assert.equal(res.status, status, path + ' ' + JSON.stringify(json.error));
  return json.data;
}
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
if (
  process.env.NODE_ENV !== 'test' ||
  !['localhost', '127.0.0.1'].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error('Use a local disposable test database');
const db = new PrismaClient();
async function account(role = 'FARMER') {
  const user = await db.user.create({
    data: {
      role,
      fullName: role + ' tester',
      email: randomUUID() + '@example.org',
      passwordHash: await bcrypt.hash(randomUUID(), 10),
    },
  });
  return {
    ...user,
    token: jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
      expiresIn: '10m',
    }),
  };
}
const [owner, vet, lab, reg, admin, other] = await Promise.all([
  account(),
  account(),
  account(),
  account(),
  account('ADMIN'),
  account(),
]);
const post = (u, body, status) => call('/workspace', u.token, body, status);
const read = (u) => call('/workspace', u.token);
const save = (body, u = owner, status = 201) =>
  call('/ledger', u.token, body, status);
const { id: farmId } = await save({
  kind: 'farm',
  name: 'Green Hills',
  state: 'Tamil Nadu',
  district: 'Chennai',
  totalAreaHectares: 4,
});
const { id: fieldId } = await save({
  kind: 'field',
  farmId,
  name: 'South',
  areaHectares: 2,
  crop: 'Rice',
  plantingDate: '2025-01-01',
  expectedHarvestDate: '2025-05-01',
});
const { id: unitId } = await save({
  kind: 'unit',
  farmId,
  name: 'Cows',
  species: 'CATTLE',
  headcount: 2,
});
const product = {
  tradeName: 'Example label',
  activeIngredient: 'Example substance',
  date: '2025-03-01',
  quantity: 15,
  quantityUnit: 'ml',
};
const { id: applicationId } = await save({
  kind: 'application',
  fieldId,
  ...product,
  chemicalType: 'FUNGICIDE',
  applicationMethod: 'SPRAY',
});
const scenario = {
  applicationId,
  soil_type: 'Alluvial',
  chemical_class: 'Diamide',
  is_banned: '0',
  recommended_dose: '15',
  temperature_c: '26',
  humidity_pct: '55',
  rainfall_mm: '0',
  phi_days_required: '10',
};
await call('/estimate', other.token, scenario, 404);
if (process.env.TEST_AI === '1') {
  const estimate = await call('/estimate', owner.token, scenario);
  assert.equal(estimate.frequency, 1);
  assert(Number.isFinite(estimate.riskScore));
  const {applicationId: _unused, ...features}=scenario;
  const demo = await call('/estimate/demo', null, {...features,crop:'Rice',chemical:'Coragen 18.5 SC',quantity:15,application_frequency:1,days_since_last_spray:10});
  assert.equal(demo.trainingData,'synthetic');
  assert(Number.isFinite(demo.riskScore));
  console.log('Crop prediction and isolated demo inference passed');
}
await post(owner, { action: 'role', userId: other.id, role: 'REGULATOR' }, 403);
await post(admin, { action: 'role', userId: owner.id, role: 'REGULATOR' }, 403);
for (const [user, role] of [
  [vet, 'VETERINARIAN'],
  [lab, 'LABORATORY'],
  [reg, 'REGULATOR'],
]) {
  await post(admin, { action: 'role', userId: user.id, role });
  assert.deepEqual((await read(user)).farms, []);
  await post(owner, { action: 'assign', email: user.email, farmId });
  assert.equal((await read(user)).farms[0].id, farmId);
}
assert.equal((await read(owner)).farms[0].members.length, 3);
const treatment = {
  kind: 'treatment',
  unitId,
  ...product,
  diagnosis: 'Test',
  withdrawalPeriodDays: '3',
  route: 'ORAL',
};
await save(treatment, lab, 403);
const savedTreatment = await save(treatment, vet);
const phi = { applicationId, phi_days_required: '0' };
assert.equal((await call('/estimate/harvest-safety', owner.token, phi)).intervalElapsed, true);
await call('/estimate/harvest-safety', other.token, phi, 404);
const amu = { treatmentId: savedTreatment.id, duration_days: '5', standard_duration_days: '4', who_cia_category: 'UNKNOWN' };
assert.equal((await call('/estimate/amr-risk', vet.token, amu)).reviewNeeded, true);
await call('/estimate/amr-risk', other.token, amu, 404);
const pathway = { treatmentId: savedTreatment.id, fieldId, composting_buffer_days: '30' };
assert.equal((await call('/estimate/one-health', owner.token, pathway)).pathwayDetected, false);
await call('/estimate/one-health', other.token, pathway, 404);
assert.equal((await call('/ledger', vet.token))[0].fields.length, 0);
assert.equal(
  (await call('/ledger', owner.token))[0].livestockUnits[0].treatments[0]
    .veterinarianId,
  vet.id,
);
await post(owner, { action: 'remove', farmId, userId: vet.id });
await save(treatment, vet, 404);
await call("/estimate/amr-risk", vet.token, amu, 404);
const createBatch = () =>
  save({ kind: 'batch', fieldId, date: '2025-05-01', quantity: 20 });
const batch = await createBatch();
const report = {
  action: 'lab',
  batchId: batch.id,
  chemical: 'Test analyte',
  measurement: '0.02',
  sampleCode: 'IX01',
  testDate: '2025-05-02',
  method: 'Test method',
};
const decision = {
  action: 'decision',
  outcome: 'VERIFIED',
  batchId: batch.id,
  reason: 'Test review',
  version: batch.updatedAt,
};
await post(reg, decision, 400);
await post(owner, report, 403);
await post(lab, report);
await post(lab, report, 400);
const current = async (id) =>
  (await read(reg)).farms[0].batches.find((b) => b.id === id);
await post(reg, decision, 400);
decision.version = (await current(batch.id)).updatedAt;
await post(reg, decision, 400);
const rule = {
  action: 'rule',
  category: 'FUNGICIDE',
  crop: 'Rice',
  chemical: 'Test analyte',
  limit: '0.01',
  source: 'Synthetic fixture',
};
await post(admin, rule);
assert.equal((await current(batch.id)).labResults[0].result, 'EXCEEDS LIMIT');
await post(reg, decision, 400);
await post(reg, { ...decision, outcome: 'HOLD' });
assert.equal((await call('/ledger/batch/' + batch.batchCode)).status, 'HOLD');
const second = await createBatch();
await post(lab, { ...report, batchId: second.id, measurement: '0.01' });
await post(reg, {
  ...decision,
  batchId: second.id,
  version: (await current(second.id)).updatedAt,
});
const verified = await call('/ledger/batch/' + second.batchCode);
assert.equal(verified.status, 'VERIFIED');
assert(!('notes' in verified));
await post(lab, { ...report, batchId: second.id }, 400);
const alert = (await read(owner)).alerts[0];
await post(owner, { action: 'read', notificationId: alert.id });
assert(!(await read(owner)).alerts.some((a) => a.id === alert.id));
assert((await read(admin)).audit.some((a) => a.entityType === 'decision'));
console.log(
  'Five roles, assignments, revocation, reports, rule checks, decisions, QR, notifications and audit passed',
);
await db.$disconnect();
