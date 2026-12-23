import { Router } from 'express';
import axios from 'axios';
import { z } from 'zod';
import { env } from '../config/env';
import { validate } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { requireRole } from '../middleware/roleGuard';
import { prisma } from '../config/database';
import { sendSuccess } from '../utils/response';
import { Errors } from '../utils/errors';

export const estimate = Router();
const number = z.string().trim().min(1).pipe(z.coerce.number().finite());
const aiHeaders = () =>
  env.AI_SERVICE_KEY ? { 'X-API-Key': env.AI_SERVICE_KEY } : {};

// ── 1. Crop pesticide risk estimate (existing RF model) ──────────────────────
const schema = z.object({
  applicationId: z.string().uuid(),
  soil_type: z.string().min(1).max(40),
  chemical_class: z.string().min(1).max(40),
  is_banned: z.enum(['0', '1']).transform(Number),
  recommended_dose: number.pipe(z.number().positive().max(1e9)),
  temperature_c: number.pipe(z.number().min(-50).max(60)),
  humidity_pct: number.pipe(z.number().min(0).max(100)),
  rainfall_mm: number.pipe(z.number().min(0).max(5000)),
  phi_days_required: number.pipe(z.number().int().min(0).max(365)),
});

// Public sandbox inference: no account data or saved-record lookup.
estimate.post('/demo', validate(schema.omit({ applicationId: true }).extend({
  crop: z.string().min(1).max(80),
  chemical: z.string().min(1).max(100),
  quantity: z.number().positive().max(1e9),
  application_frequency: z.number().int().min(1).max(1000),
  days_since_last_spray: z.number().int().min(0).max(36500),
})), async (req, res, next) => {
  try {
    const response = await axios.post(env.AI_SERVICE_URL + '/predict-pesticide-risk', req.body, {timeout: 10000, headers: aiHeaders()});
    const result = z.object({riskLevel:z.enum(['LOW','MEDIUM','HIGH']),riskScore:z.number().min(0).max(100),modelVersion:z.literal('indiax-rf-pesticide-v1.1'),trainingData:z.literal('synthetic')}).parse(response.data);
    sendSuccess(res,{...result,frequency:req.body.application_frequency,days:req.body.days_since_last_spray});
  } catch (e) { next(Errors.BAD_REQUEST('Sample model unavailable or unsupported crop/product.')); }
});

estimate.post(
  '/',
  authenticate,
  requireRole('FARMER'),
  validate(schema),
  async (req, res, next) => {
    try {
      const { applicationId, ...features } = req.body as z.infer<typeof schema>;
      const app = await prisma.chemicalApplication.findFirst({
        where: {
          id: applicationId,
          field: {
            isActive: true,
            farm: { ownerId: req.user!.id, isActive: true },
          },
        },
        include: { cropCycle: { include: { crop: true } }, chemical: true },
      });
      if (!app?.cropCycle) throw Errors.NOT_FOUND('Crop application');
      const frequency = await prisma.chemicalApplication.count({
        where: {
          cropCycleId: app.cropCycleId,
          fieldId: app.fieldId,
          applicationDate: { lte: app.applicationDate },
        },
      });
      const days = Math.floor(
        (Date.now() + 19800000 - app.applicationDate.getTime()) / 86400000,
      );
      const crop = app.cropCycle.crop.name
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase());
      try {
        const response = await axios.post(
          env.AI_SERVICE_URL + '/predict-pesticide-risk',
          {
            ...features,
            crop,
            chemical: app.chemical.tradeName,
            quantity: app.quantity,
            application_frequency: frequency,
            days_since_last_spray: days,
          },
          { timeout: 10000, headers: aiHeaders() },
        );
        const result = z
          .object({
            riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']),
            riskScore: z.number().min(0).max(100),
            modelVersion: z.literal('indiax-rf-pesticide-v1.1'),
            trainingData: z.literal('synthetic'),
          })
          .parse(response.data);
        sendSuccess(res, { ...result, frequency, days });
      } catch (e) {
        if (axios.isAxiosError(e) && e.response?.status === 422)
          throw Errors.BAD_REQUEST(
            'Unsupported crop or inputs for this model.',
          );
        throw Errors.SERVICE_UNAVAILABLE('Crop prediction');
      }
    } catch (e) {
      next(e);
    }
  },
);

// ── 2. PHI Harvest Safety Chronometer (advisory, owner-scoped) ───────────────
const phiSchema = z.object({
  applicationId: z.string().uuid(),
  phi_days_required: number.pipe(z.number().int().min(0).max(365)),
});

estimate.post(
  '/harvest-safety',
  authenticate,
  requireRole('FARMER'),
  validate(phiSchema),
  async (req, res, next) => {
    try {
      const { applicationId, phi_days_required } = req.body as z.infer<
        typeof phiSchema
      >;
      const app = await prisma.chemicalApplication.findFirst({
        where: {
          id: applicationId,
          field: {
            isActive: true,
            farm: { ownerId: req.user!.id, isActive: true },
          },
        },
        include: { cropCycle: { include: { crop: true } }, chemical: true },
      });
      if (!app) throw Errors.NOT_FOUND('Crop application');

      const daysElapsed = Math.max(
        0,
        Math.floor(
          (Date.now() + 19800000 - app.applicationDate.getTime()) / 86400000,
        ),
      );
      const crop = app.cropCycle?.crop.name ?? 'Crop';

      const daysRemaining = Math.max(0, phi_days_required - daysElapsed);
      return sendSuccess(res, {
        intervalElapsed: daysRemaining === 0,
        daysRemaining, phiRequiredDays: phi_days_required, daysElapsed,
        explanation: 'Compares the entered label interval with the selected application date only. Check all applications and obtain any required residue evidence before harvest.',
        crop, chemical: app.chemical.tradeName, source: 'rule-check',
      });
    } catch (e) {
      next(e);
    }
  },
);

// ── 3. Veterinary AMU Stewardship Check (owner or assigned vet) ──────────────
const amrSchema = z.object({
  treatmentId: z.string().uuid(),
  duration_days: number.pipe(z.number().int().min(1).max(180)),
  standard_duration_days: number.pipe(z.number().int().min(1).max(180)),
  who_cia_category: z.enum(['HPCIA', 'CIA', 'HIA', 'IA', 'UNKNOWN']),
});

estimate.post(
  '/amr-risk',
  authenticate,
  requireRole('FARMER', 'VETERINARIAN'),
  validate(amrSchema),
  async (req, res, next) => {
    try {
      const { treatmentId, duration_days, standard_duration_days, who_cia_category } =
        req.body as z.infer<typeof amrSchema>;
      const isVet = req.user!.role === 'VETERINARIAN';
      const treatment = await prisma.treatment.findFirst({
        where: {
          id: treatmentId,
          unit: {
            isActive: true,
            farm: isVet
              ? {
                  isActive: true,
                  members: {
                    some: { userId: req.user!.id, role: 'VETERINARIAN' },
                  },
                }
              : { ownerId: req.user!.id, isActive: true },
          },
        },
        include: { chemical: true, unit: true },
      });
      if (!treatment) throw Errors.NOT_FOUND('Veterinary treatment');

      const exceedsReference = duration_days > standard_duration_days;
      const reasons = [
        exceedsReference
          ? 'Entered course length exceeds the entered reference duration.'
          : 'Entered course length does not exceed the entered reference duration.',
        who_cia_category === 'UNKNOWN'
          ? 'Antimicrobial category is unknown.'
          : 'Antimicrobial category is user-entered and has not been independently verified.',
        'Duration and classification alone cannot establish misuse or clinical suitability. Review with the treating veterinarian.',
      ];
      return sendSuccess(res, {
        reviewNeeded: exceedsReference || who_cia_category === 'UNKNOWN' || who_cia_category === 'HPCIA',
        exceedsReference, whoCiaClassification: who_cia_category, reasons,
        drug: treatment.chemical.tradeName, unit: treatment.unit.name, source: 'rule-check',
      });
    } catch (e) {
      next(e);
    }
  },
);

// ── 4. One Health Cross-Contamination Check (owner-scoped) ───────────────────
const oneHealthSchema = z.object({
  treatmentId: z.string().uuid(),
  fieldId: z.string().uuid(),
  composting_buffer_days: number.pipe(z.number().int().min(0).max(365)),
});

estimate.post(
  '/one-health',
  authenticate,
  requireRole('FARMER'),
  validate(oneHealthSchema),
  async (req, res, next) => {
    try {
      const { treatmentId, fieldId, composting_buffer_days } =
        req.body as z.infer<typeof oneHealthSchema>;
      const [treatment, field] = await Promise.all([
        prisma.treatment.findFirst({
          where: {
            id: treatmentId,
            unit: {
              isActive: true,
              farm: { ownerId: req.user!.id, isActive: true },
            },
          },
          include: { chemical: true, unit: true },
        }),
        prisma.field.findFirst({
          where: {
            id: fieldId,
            isActive: true,
            farm: { ownerId: req.user!.id, isActive: true },
          },
          include: {
            cropCycles: {
              orderBy: { plantingDate: 'desc' },
              take: 1,
              include: { crop: true },
            },
          },
        }),
      ]);
      if (!treatment) throw Errors.NOT_FOUND('Veterinary treatment');
      if (!field) throw Errors.NOT_FOUND('Field');

      const targetCrop = field.cropCycles[0]?.crop.name ?? field.name;

      if (treatment.unit.farmId !== field.farmId)
        throw Errors.BAD_REQUEST('Select a treatment and field from the same farm.');
      return sendSuccess(res, {
        source: 'scenario', pathwayDetected: false, compostingBufferDays: composting_buffer_days,
        alert: `Hypothetical manure transfer from ${treatment.unit.name} to ${targetCrop}; entered composting interval: ${composting_buffer_days} days. No actual transfer or contamination was detected.`,
        mitigation: 'Confirm manure handling, treatment history and applicable requirements with qualified specialists. Composting duration alone cannot establish safety.',
      });
    } catch (e) {
      next(e);
    }
  },
);
