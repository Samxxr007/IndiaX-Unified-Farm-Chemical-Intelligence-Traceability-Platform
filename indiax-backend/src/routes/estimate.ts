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

      try {
        const response = await axios.post(
          env.AI_SERVICE_URL + '/harvest-safety',
          {
            crop,
            chemical: app.chemical.tradeName,
            days_since_last_spray: daysElapsed,
            phi_days_required,
          },
          { timeout: 6000, headers: aiHeaders() },
        );
        return sendSuccess(res, {
          ...response.data,
          crop,
          chemical: app.chemical.tradeName,
          source: 'ai-service',
        });
      } catch {
        const remaining = Math.max(0, phi_days_required - daysElapsed);
        const isSafe = daysElapsed >= phi_days_required;
        return sendSuccess(res, {
          isSafe,
          daysRemaining: remaining,
          phiRequiredDays: phi_days_required,
          daysElapsed,
          riskLevel: isSafe ? 'LOW' : remaining > 5 ? 'HIGH' : 'MEDIUM',
          explanation: isSafe
            ? `Entered interval (${phi_days_required} days) has elapsed.`
            : `Wait ${remaining} more day(s) before reaching the entered ${phi_days_required}-day interval.`,
          crop,
          chemical: app.chemical.tradeName,
          modelVersion: 'indiax-phi-check-fallback',
          source: 'rule-fallback',
        });
      }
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

      try {
        const response = await axios.post(
          env.AI_SERVICE_URL + '/antimicrobial-misuse',
          {
            animal_species: treatment.unit.species,
            disease: treatment.diagnosis ?? 'Unspecified',
            drug: treatment.chemical.tradeName,
            who_cia_category:
              who_cia_category === 'UNKNOWN' ? 'CIA' : who_cia_category,
            dosage: treatment.dose,
            duration_days,
            standard_duration_days,
          },
          { timeout: 6000, headers: aiHeaders() },
        );
        return sendSuccess(res, {
          ...response.data,
          drug: treatment.chemical.tradeName,
          unit: treatment.unit.name,
          source: 'ai-service',
        });
      } catch {
        const drugText = (
          treatment.chemical.tradeName +
          ' ' +
          treatment.chemical.activeIngredient
        ).toLowerCase();
        const isHpcia =
          who_cia_category === 'HPCIA' ||
          /enrofloxacin|ciprofloxacin|colistin|ceftiofur|macrolide/.test(
            drugText,
          );
        const exceedsDuration = duration_days > standard_duration_days;
        const score = Math.min(
          100,
          (isHpcia ? 62 : 24) + (exceedsDuration ? 22 : 0),
        );
        const reasons: string[] = [];
        if (isHpcia) {
          reasons.push(
            'Flagged as Highest Priority Critically Important Antimicrobial (WHO HPCIA).',
          );
        }
        if (exceedsDuration) {
          reasons.push(
            `Course length (${duration_days}d) exceeds reference duration (${standard_duration_days}d).`,
          );
        }
        return sendSuccess(res, {
          isMisuse: isHpcia || exceedsDuration,
          riskLevel: score >= 65 ? 'HIGH' : score >= 40 ? 'MEDIUM' : 'LOW',
          amrRiskScore: score,
          whoCiaClassification: isHpcia ? 'HPCIA' : who_cia_category,
          reasons: reasons.length
            ? reasons
            : ['Within entered reference duration; confirm clinically with vet.'],
          drug: treatment.chemical.tradeName,
          unit: treatment.unit.name,
          modelVersion: 'indiax-amu-check-fallback',
          source: 'rule-fallback',
        });
      }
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

      try {
        const response = await axios.post(
          env.AI_SERVICE_URL + '/cross-contamination',
          {
            source_herd: treatment.unit.name,
            target_crop: targetCrop,
            antibiotic_administered: treatment.chemical.tradeName,
            composting_buffer_days,
          },
          { timeout: 6000, headers: aiHeaders() },
        );
        return sendSuccess(res, {
          ...response.data,
          source: 'ai-service',
        });
      } catch {
        const riskLevel =
          composting_buffer_days < 14
            ? 'HIGH'
            : composting_buffer_days < 30
              ? 'MEDIUM'
              : 'LOW';
        const score =
          riskLevel === 'HIGH' ? 75 : riskLevel === 'MEDIUM' ? 45 : 15;
        return sendSuccess(res, {
          pathwayDetected: true,
          riskLevel,
          oneHealthScore: score,
          alert: `Manure transfer from ${treatment.unit.name} (${treatment.chemical.tradeName}) to ${targetCrop} with ${composting_buffer_days} day(s) composting.`,
          mitigation:
            'Advisory guidance: maintain at least a 30-day aerobic composting buffer before applying treated herd manure to edible crop parcels.',
          modelVersion: 'indiax-onehealth-check-fallback',
          source: 'rule-fallback',
        });
      }
    } catch (e) {
      next(e);
    }
  },
);
