import { notify } from './workspace';
import { requireRole } from '../middleware/roleGuard';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  ApplicationMethod,
  ChemicalType,
  LivestockSpecies,
  TreatmentRoute,
} from '@prisma/client';
import { prisma } from '../config/database';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { Errors } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const ledgerRouter = Router();
const name = z.string().trim().min(1).max(100);
const id = z.string().uuid();
const amount = z.coerce.number().positive().max(1e9);
const date = z
  .string()
  .date()
  .transform((s) => new Date(s));
const recorded = date.refine(
  (d) =>
    d.toISOString().slice(0, 10) <=
    new Date(Date.now() + 19800000).toISOString().slice(0, 10),
  'Future date',
);
const coordinate = (min:number,max:number) => z.union([z.literal('').transform(()=>undefined), z.coerce.number().min(min).max(max)]).optional();
const product = {
  tradeName: name,
  activeIngredient: name,
  quantity: amount,
  quantityUnit: name,
  date: recorded,
};
const record = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('farm'),
    name,
    state: name,
    district: name,
    totalAreaHectares: amount,
  }),
  z.object({
    kind: z.literal('field'),
    farmId: id,
    name,
    areaHectares: amount,
    latitude: coordinate(-90,90),
    longitude: coordinate(-180,180),
    crop: name,
    plantingDate: recorded,
    expectedHarvestDate: date,
  }),
  z.object({
    kind: z.literal('unit'),
    farmId: id,
    name,
    species: z.nativeEnum(LivestockSpecies),
    headcount: amount.int(),
  }),
  z.object({
    kind: z.literal('application'),
    fieldId: id,
    ...product,
    chemicalType: z
      .nativeEnum(ChemicalType)
      .refine((t) => t !== 'VETERINARY_DRUG'),
    applicationMethod: z.nativeEnum(ApplicationMethod),
  }),
  z.object({
    kind: z.literal('treatment'),
    unitId: id,
    ...product,
    route: z.nativeEnum(TreatmentRoute),
    diagnosis: name,
    withdrawalPeriodDays: z
      .string()
      .regex(/^\d{1,4}$/)
      .transform(Number),
  }),
  z.object({
    kind: z.literal('batch'),
    fieldId: id,
    date: recorded,
    quantity: amount,
  }),
]);

ledgerRouter.get('/batch/:code', async (req, res, next) => {
  try {
    const batch = await prisma.harvestBatch.findUnique({
      where: { batchCode: String(req.params.code) },
      select: {
        batchCode: true,
        harvestDate: true,
        quantity: true,
        quantityUnit: true,
        status: true,
        cropCycle: { select: { crop: { select: { name: true } } } },
      },
    });
    if (!batch) throw Errors.NOT_FOUND('Batch');
    sendSuccess(res, batch);
  } catch (e) {
    next(e);
  }
});
ledgerRouter.use(authenticate, requireRole('FARMER', 'VETERINARIAN'));
ledgerRouter.get('/', async (req, res, next) => {
  try {
    const vet = req.user!.role === 'VETERINARIAN';
    const farms = await prisma.farm.findMany({
      where: {
        ...(vet
          ? {
              members: { some: { userId: req.user!.id, role: 'VETERINARIAN' } },
            }
          : { ownerId: req.user!.id }),
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        district: true,
        state: true,
        totalAreaHectares: true,
        fields: {
          where: vet ? { id: '' } : { isActive: true },
          include: {
            cropCycles: {
              orderBy: { plantingDate: 'desc' },
              take: 1,
              include: { crop: true },
            },
            applications: { include: { chemical: true } },
            harvestBatches: true,
          },
        },
        livestockUnits: {
          where: { isActive: true },
          include: { treatments: { include: { chemical: true } } },
        },
      },
    });
    sendSuccess(res, farms);
  } catch (e) {
    next(e);
  }
});
ledgerRouter.post('/', validate(record), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof record>;
    const ownerId = req.user!.id;
    const vet = req.user!.role === 'VETERINARIAN';
    if (vet && input.kind !== 'treatment') throw Errors.FORBIDDEN();
    const farm = vet
      ? {
          members: { some: { userId: ownerId, role: 'VETERINARIAN' } },
          isActive: true,
        }
      : { ownerId, isActive: true };
    const saved = await prisma.$transaction(
      async (tx) => {
        if (input.kind === 'farm') {
          const { kind, ...data } = input;
          return tx.farm.create({ data: { ...data, ownerId } });
        }
        if (input.kind === 'field' || input.kind === 'unit') {
          const parent = await tx.farm.findFirst({
            where: { id: input.farmId, ...farm },
            include: { fields: { where: { isActive: true } } },
          });
          if (!parent) throw Errors.NOT_FOUND('Farm');
          if (input.kind === 'unit') {
            const { kind, ...data } = input;
            return tx.livestockUnit.create({ data });
          }
          const { kind, crop, plantingDate, expectedHarvestDate, ...data } =
            input;
          if ((data.latitude === undefined) !== (data.longitude === undefined)) throw Errors.BAD_REQUEST('Enter both parcel coordinates or neither.');
          if (expectedHarvestDate < plantingDate)
            throw Errors.BAD_REQUEST('Harvest must follow planting.');
          if (
            parent.fields.reduce(
              (n, f) => n + f.areaHectares,
              data.areaHectares,
            ) >
            parent.totalAreaHectares + 1e-9
          )
            throw Errors.BAD_REQUEST('Field areas exceed the farm area.');
          return tx.field.create({
            data: {
              ...data,
              cropCycles: {
                create: {
                  plantingDate,
                  expectedHarvestDate,
                  crop: {
                    connectOrCreate: {
                      where: { name: crop },
                      create: { name: crop },
                    },
                  },
                },
              },
            },
          });
        }
        if (input.kind === 'treatment') {
          const {
            unitId,
            tradeName,
            activeIngredient,
            route,
            diagnosis,
            withdrawalPeriodDays,
          } = input;
          const herd = await tx.livestockUnit.findFirst({
            where: { id: unitId, isActive: true, farm },
          });
          if (!herd) throw Errors.NOT_FOUND('Unit');
          await notify(
            tx,
            herd.farmId,
            'Treatment recorded · ' + herd.name,
            ownerId,
            ['VETERINARIAN'],
          );
          return tx.treatment.create({
            data: {
              ...(vet ? { veterinarian: { connect: { id: ownerId } } } : {}),
              unit: { connect: { id: unitId } },
              chemical: {
                create: {
                  tradeName,
                  activeIngredient,
                  chemicalType: 'VETERINARY_DRUG',
                  isActive: false,
                },
              },
              startDate: input.date,
              endDate: input.date,
              dose: input.quantity,
              doseUnit: input.quantityUnit,
              route,
              diagnosis,
              withdrawalPeriodDays,
            },
          });
        }
        const field = await tx.field.findFirst({
          where: { id: input.fieldId, isActive: true, farm },
          include: {
            cropCycles: { orderBy: { plantingDate: 'desc' }, take: 1 },
          },
        });
        if (!field) throw Errors.NOT_FOUND('Field');
        const cycle = field.cropCycles[0];
        if (!cycle || input.date < cycle.plantingDate)
          throw Errors.BAD_REQUEST(
            'Choose a field with a crop planted by this date.',
          );
        if (input.kind === 'batch') {
          await notify(
            tx,
            field.farmId,
            'New harvest · ' + field.name,
            ownerId,
            ['LABORATORY', 'REGULATOR'],
          );
          return tx.harvestBatch.create({
            data: {
              fieldId: field.id,
              cropCycleId: cycle.id,
              batchCode: 'IX-' + randomUUID(),
              harvestDate: input.date,
              quantity: input.quantity,
            },
          });
        }
        const {
          tradeName,
          activeIngredient,
          chemicalType,
          quantity,
          quantityUnit,
          applicationMethod,
        } = input;
        // Record label details without promoting user entries to active registry products.
        return tx.chemicalApplication.create({
          data: {
            field: { connect: { id: field.id } },
            cropCycle: { connect: { id: cycle.id } },
            applicatorId: ownerId,
            applicationDate: input.date,
            quantity,
            quantityUnit,
            applicationMethod,
            chemical: {
              create: {
                tradeName,
                activeIngredient,
                chemicalType,
                isActive: false,
              },
            },
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    sendSuccess(res, saved, 201);
  } catch (e) {
    next(e);
  }
});
