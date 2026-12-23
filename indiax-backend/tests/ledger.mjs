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
async function account() {
  const credentials = {
    email: randomUUID() + '@example.org',
    password: randomUUID(),
  };
  await call(
    '/auth/register',
    null,
    { ...credentials, fullName: 'Test farmer' },
    201,
  );
  return (await call('/auth/login', null, credentials)).accessToken;
}
const a = await account(),
  b = await account();
const add = (body, token = a, status = 201) =>
  call('/ledger', token, body, status);
await call('/ledger', null, null, 401);
const { id: farmId } = await add({
  kind: 'farm',
  name: 'South',
  district: 'Chennai',
  state: 'Tamil Nadu',
  totalAreaHectares: 4,
});
const field = {
  kind: 'field',
  farmId,
  name: 'East',
  areaHectares: 3,
  crop: 'Tomato',
  latitude: '13.08', longitude: '80.27',
  plantingDate: '2025-02-01',
  expectedHarvestDate: '2025-05-01',
};
await add(field, b, 404);
await add({...field, longitude:''}, a, 400);
const { id: fieldId } = await add(field);
assert.equal((await call('/ledger',a))[0].fields[0].latitude,13.08);
await add(field, a, 400);
const { id: unitId } = await add({
  kind: 'unit',
  farmId,
  name: 'North',
  species: 'CATTLE',
  headcount: 3,
});
const product = {
  tradeName: 'Example label',
  activeIngredient: 'Example ingredient',
  date: '2025-03-01',
  quantity: 2,
  quantityUnit: 'ml',
};
const treatment = {
  kind: 'treatment',
  unitId,
  ...product,
  diagnosis: 'Example',
  withdrawalPeriodDays: '2',
  route: 'ORAL',
};
const application = {
  kind: 'application',
  fieldId,
  ...product,
  chemicalType: 'FUNGICIDE',
  applicationMethod: 'SPRAY',
};
for (const entry of [treatment, application]) {
  await add(entry, b, 404);
  await add(entry);
}
const { batchCode } = await add({
  kind: 'batch',
  fieldId,
  date: '2025-05-02',
  quantity: 20,
});
assert.deepEqual(await call('/ledger', b), []);
const [farm] = await call('/ledger', a);
assert.equal(farm.fields[0].applications.length, 1);
assert.equal(farm.livestockUnits[0].treatments.length, 1);
const batch = await call('/ledger/batch/' + batchCode);
assert.equal(batch.status, 'PENDING');
assert.equal(batch.cropCycle.crop.name, 'Tomato');
assert(!('ownerId' in batch));
await call('/ledger/batch/unknown', null, null, 404);
console.log('Ledger integration passed');
