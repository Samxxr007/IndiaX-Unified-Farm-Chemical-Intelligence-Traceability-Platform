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
          {
            timeout: 10000,
            headers: env.AI_SERVICE_KEY
              ? { 'X-API-Key': env.AI_SERVICE_KEY }
              : {},
          },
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
