import { Router } from 'express';
import { Prisma, UserRole, ChemicalType } from '@prisma/client';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { prisma } from '../config/database';
import { Errors } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const workspace = Router();
workspace.use(authenticate);
const id = z.string().uuid();
const label = z.string().trim().min(1).max(160);
const level = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,8})?$/)
  .transform(Number);
const specialist = z.enum(['VETERINARIAN', 'LABORATORY', 'REGULATOR']);
const ruleFilter = { isActive: true, ruleType: 'LEDGER_MRL', unit: 'mg/kg' };
const normalize = (value: string) => value.trim().toLowerCase();
const instructions = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('role'),
    userId: id,
    role: z.union([specialist, z.literal('FARMER')]),
  }),
  z.object({
    action: z.literal('assign'),
    farmId: id,
    email: z.string().trim().email(),
  }),
  z.object({ action: z.literal('remove'), farmId: id, userId: id }),
  z.object({
    action: z.literal('rule'),
    category: z.nativeEnum(ChemicalType),
    chemical: label,
    crop: label,
    source: label,
    limit: level,
  }),
  z.object({
    action: z.literal('lab'),
    batchId: id,
    chemical: label,
    sampleCode: label,
    measurement: level,
    method: label,
    testDate: z.string().date(),
  }),
  z.object({
    action: z.literal('decision'),
    batchId: id,
    outcome: z.enum(['HOLD', 'REJECTED', 'VERIFIED']),
    reason: label,
    version: z.string().datetime(),
  }),
  z.object({ action: z.literal('read'), notificationId: id }),
]);
const ruleSelect = {
  id: true,
  commodity: true,
  sourceReference: true,
  value: true,
  chemical: { select: { activeIngredient: true } },
};
type Rule = Prisma.RegulatoryRuleGetPayload<{ select: typeof ruleSelect }>;
function compare(rules: Rule[], crop: string, chemical: string, value: number) {
  const matches = rules.filter(
    (r) =>
      normalize(r.commodity) === normalize(crop) &&
      normalize(r.chemical.activeIngredient) === normalize(chemical),
  );
  const rule = matches[0];
  if (matches.length !== 1 || rule.value === null || !rule.sourceReference)
    return { result: 'NO RULE' };
  return {
    result: value <= rule.value ? 'WITHIN LIMIT' : 'EXCEEDS LIMIT',
    limit: rule.value,
    source: rule.sourceReference,
    ruleId: rule.id,
  };
}
const profile = { id: true, fullName: true, email: true, role: true };
export async function notify(
  tx: Prisma.TransactionClient,
  farmId: string,
  message: string,
  actor: string,
  roles: UserRole[],
) {
  const farm = await tx.farm.findUniqueOrThrow({
    where: { id: farmId },
    include: {
      members: { where: { user: { role: { in: roles }, isActive: true } } },
    },
  });
  const users = new Set([farm.ownerId, ...farm.members.map((m) => m.userId)]);
  users.delete(actor);
  if (users.size)
    await tx.notification.createMany({
      data: [...users].map((userId) => ({
        userId,
        title: farm.name,
        message,
        entityId: farmId,
        entityType: 'FARM',
      })),
    });
}
workspace.get('/', async (req, res, next) => {
  try {
    const { id: userId, role } = req.user!;
    const alerts = await prisma.notification.findMany({
      where: { userId, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const rules =
      role === 'VETERINARIAN'
        ? []
        : await prisma.regulatoryRule.findMany({
            where: ruleFilter,
            select: ruleSelect,
          });
    if (role === 'ADMIN') {
      const users = await prisma.user.findMany({
        where: { isActive: true },
        select: { ...profile, _count: { select: { ownedFarms: true } } },
        orderBy: { createdAt: 'desc' },
      });
      const audit = await prisma.auditLog.findMany({
        orderBy: { timestamp: 'desc' },
        take: 30,
        select: {
          action: true,
          entityType: true,
          timestamp: true,
          user: { select: { fullName: true } },
        },
      });
      return sendSuccess(res, { role, alerts, users, audit, rules, farms: [] });
    }
    const owner = role === 'FARMER';
    if (!owner && !specialist.safeParse(role).success) throw Errors.FORBIDDEN();
    const farms = await prisma.farm.findMany({
      where: {
        isActive: true,
        ...(owner
          ? { ownerId: userId }
          : { members: { some: { userId, role } } }),
      },
      select: {
        id: true,
        name: true,
        district: true,
        members: {
          where: owner ? {} : { id: '' },
          select: { user: { select: profile } },
        },
        fields: {
          where: role === 'VETERINARIAN' ? { id: '' } : { isActive: true },
          select: {
            name: true,
            harvestBatches: {
              orderBy: { harvestDate: 'desc' },
              select: {
                id: true,
                harvestDate: true,
                status: true,
                batchCode: true,
                quantity: true,
                quantityUnit: true,
                notes: true,
                updatedAt: true,
                cropCycle: { select: { crop: { select: { name: true } } } },
                labResults: {
                  select: {
                    sampleCode: true,
                    testDate: true,
                    chemical: true,
                    measuredValue: true,
                    testMethod: true,
                    laboratory: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    sendSuccess(res, {
      alerts,
      role,
      rules,
      farms: farms.map((f) => ({
        id: f.id,
        name: f.name,
        district: f.district,
        members: f.members?.map((m) => m.user),
        batches: f.fields?.flatMap((field) =>
          field.harvestBatches.map((b) => {
            const crop = b.cropCycle?.crop.name || '';
            return {
              ...b,
              crop,
              field: field.name,
              labResults: b.labResults.map((r) => ({
                ...r,
                ...compare(rules, crop, r.chemical, r.measuredValue),
              })),
            };
          }),
        ),
      })),
    });
  } catch (e) {
    next(e);
  }
});
workspace.post('/', validate(instructions), async (req, res, next) => {
  try {
    const { id: userId, role } = req.user!;
    const input = req.body as z.infer<typeof instructions>;
    const check = (required: string) => {
      if (required !== role) throw Errors.FORBIDDEN();
    };
    await prisma.$transaction(
      async (tx) => {
        if (input.action === 'read') {
          await tx.notification.updateMany({
            where: { id: input.notificationId, userId },
            data: { isRead: true },
          });
          return;
        }
        let entityId: string;
        if (input.action === 'role') {
          check('ADMIN');
          const person = await tx.user.findUnique({
            where: { id: input.userId },
            include: { _count: { select: { ownedFarms: true } } },
          });
          if (
            !person ||
            person.role === 'ADMIN' ||
            person._count.ownedFarms ||
            !person.isActive
          )
            throw Errors.FORBIDDEN(
              'Choose an active account without owned farms.',
            );
          await tx.farmMember.deleteMany({ where: { userId: person.id } });
          await tx.notification.deleteMany({
            where: { userId: person.id, entityType: 'FARM' },
          });
          await tx.user.update({
            where: { id: person.id },
            data: { role: input.role },
          });
          await tx.notification.create({
            data: {
              userId: person.id,
              title: 'Role changed',
              message: 'Sign in again to open your new workspace.',
            },
          });
          entityId = person.id;
        } else if (input.action === 'rule') {
          check('ADMIN');
          const commodity = normalize(input.crop),
            activeIngredient = normalize(input.chemical);
          await tx.regulatoryRule.updateMany({
            where: { ...ruleFilter, commodity, chemical: { activeIngredient } },
            data: { isActive: false },
          });
          const rule = await tx.regulatoryRule.create({
            data: {
              ...ruleFilter,
              commodity,
              value: input.limit,
              sourceReference: input.source,
              sourceAuthority: 'Workspace administrator',
              effectiveDate: new Date(),
              chemical: {
                create: {
                  tradeName: activeIngredient,
                  activeIngredient,
                  chemicalType: input.category,
                  isActive: false,
                },
              },
            },
          });
          entityId = rule.id;
        } else if (input.action === 'assign' || input.action === 'remove') {
          check('FARMER');
          const farm = await tx.farm.findFirst({
            where: { id: input.farmId, ownerId: userId, isActive: true },
          });
          if (!farm) throw Errors.NOT_FOUND('Farm');
          entityId = farm.id;
          if (input.action === 'assign') {
            const person = await tx.user.findUnique({
              where: { email: input.email },
            });
            if (
              !person ||
              !person.isActive ||
              !specialist.safeParse(person.role).success
            )
              throw Errors.BAD_REQUEST(
                'No approved specialist found with this email.',
              );
            await tx.farmMember.create({
              data: { farmId: farm.id, userId: person.id, role: person.role },
            });
            await tx.notification.create({
              data: {
                userId: person.id,
                title: farm.name,
                message: 'Farm access granted.',
                entityId: farm.id,
                entityType: 'FARM',
              },
            });
          } else {
            await tx.farmMember.deleteMany({
              where: { farmId: farm.id, userId: input.userId },
            });
            await tx.notification.deleteMany({
              where: { userId: input.userId, entityId: farm.id },
            });
          }
        } else {
          check(input.action === 'lab' ? 'LABORATORY' : 'REGULATOR');
          const batch = await tx.harvestBatch.findFirst({
            where: {
              id: input.batchId,
              field: {
                isActive: true,
                farm: { isActive: true, members: { some: { userId, role } } },
              },
            },
            include: {
              field: true,
              cropCycle: { include: { crop: true } },
              labResults: true,
            },
          });
          if (!batch) throw Errors.NOT_FOUND('Batch');
          if (['VERIFIED', 'REJECTED'].includes(batch.status))
            throw Errors.BAD_REQUEST('This review has closed.');
          entityId = batch.id;
          if (input.action === 'lab') {
            const testDate = new Date(input.testDate);
            if (
              testDate < batch.harvestDate ||
              input.testDate >
                new Date(Date.now() + 19800000).toISOString().slice(0, 10)
            )
              throw Errors.BAD_REQUEST(
                'Test date must be between harvest and today.',
              );
            if (
              batch.labResults.some(
                (r) =>
                  r.sampleCode === input.sampleCode &&
                  normalize(r.chemical) === normalize(input.chemical),
              )
            )
              throw Errors.BAD_REQUEST(
                'This sample and analyte are already recorded.',
              );
            await tx.labResult.create({
              data: {
                batchId: batch.id,
                chemical: input.chemical,
                sampleCode: input.sampleCode,
                testDate,
                testMethod: input.method,
                measuredValue: input.measurement,
                unit: 'mg/kg',
                laboratory: req.user!.fullName,
                status: 'REPORTED',
              },
            });
            await tx.harvestBatch.update({
              where: { id: batch.id },
              data: { status: 'UNDER_REVIEW' },
            });
            await notify(
              tx,
              batch.field.farmId,
              'Lab report added · ' + batch.batchCode,
              userId,
              ['REGULATOR'],
            );
          } else {
            if (batch.updatedAt.toISOString() !== input.version)
              throw Errors.BAD_REQUEST(
                'Batch changed. Refresh and review again.',
              );
            const rules = await tx.regulatoryRule.findMany({
              where: ruleFilter,
              select: ruleSelect,
            });
            const evidence = batch.labResults.map((r) => ({
              id: r.id,
              ...compare(
                rules,
                batch.cropCycle?.crop.name || '',
                r.chemical,
                r.measuredValue,
              ),
            }));
            if (
              input.outcome === 'VERIFIED' &&
              (!evidence.length ||
                evidence.some((e) => e.result !== 'WITHIN LIMIT') ||
                batch.labResults.some(
                  (r) => r.unit !== 'mg/kg' || r.status !== 'REPORTED',
                ))
            )
              throw Errors.BAD_REQUEST(
                'Verification requires a reported result and matching limits for all measurements.',
              );
            await tx.harvestBatch.update({
              where: { id: batch.id },
              data: { status: input.outcome, notes: input.reason },
            });
            await tx.auditLog.create({
              data: {
                userId,
                action: 'UPDATE_BATCH',
                entityId,
                entityType: 'decision',
                metadata: { ...input, evidence },
              },
            });
            await notify(
              tx,
              batch.field.farmId,
              input.outcome + ' · ' + batch.batchCode,
              userId,
              ['LABORATORY'],
            );
            return;
          }
        }
        await tx.auditLog.create({
          data: {
            userId,
            entityId,
            entityType: input.action,
            action:
              input.action === 'lab'
                ? 'UPLOAD_LAB_RESULT'
                : input.action === 'rule'
                  ? 'CHANGE_REGULATORY_DATA'
                  : 'UPDATE_FARM',
            metadata: input,
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    sendSuccess(res, { saved: true });
  } catch (e) {
    next(e);
  }
});
