import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { authorize } from '../middlewares/authorize';
import { formatZodError } from '../utils/validation';

const uploadLimitOptions = [10, 20, 30, 40, 50] as const;

const updateSettingsSchema = z.object({
  uploadLimitMb: z.union([
    z.literal(10),
    z.literal(20),
    z.literal(30),
    z.literal(40),
    z.literal(50),
  ]),
});

export async function adminSettingsRoutes(app: FastifyInstance) {
  app.get('/admin/settings', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async () => {
    const settings = await prisma.systemSetting.findUnique({
      where: { id: 'system' },
      select: { uploadLimitMb: true, updatedAt: true },
    });

    return {
      settings: {
        uploadLimitMb: settings?.uploadLimitMb ?? 20,
        updatedAt: settings?.updatedAt ?? null,
      },
      allowedUploadLimitsMb: uploadLimitOptions,
    };
  });

  app.put('/admin/settings', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    try {
      const { uploadLimitMb } = updateSettingsSchema.parse(request.body);

      const settings = await prisma.systemSetting.upsert({
        where: { id: 'system' },
        create: {
          id: 'system',
          uploadLimitMb,
        },
        update: {
          uploadLimitMb,
        },
        select: {
          uploadLimitMb: true,
          updatedAt: true,
        },
      });

      return {
        settings,
        allowedUploadLimitsMb: uploadLimitOptions,
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });
}
