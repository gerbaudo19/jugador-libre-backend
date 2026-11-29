import { z } from 'zod';

export const scoutTypeEnum = z.enum(['club', 'agente', 'academia', 'independiente'], {
  errorMap: () => ({
    message: 'Debe seleccionar un tipo de reclutador válido: Club Oficial, Agente/Intermediario, Academia/Escuela o DT/Scout Independiente',
  }),
});

export const saveScoutProfileSchema = z.object({
  organizationName: z
    .string({ required_error: 'El nombre de la institución es obligatorio' })
    .trim()
    .min(2, { message: 'El nombre de la institución debe tener al menos 2 caracteres' })
    .max(100, { message: 'El nombre no puede exceder 100 caracteres' }),
  scoutType: scoutTypeEnum,
  competitionCategory: z
    .string()
    .trim()
    .min(2, { message: 'La categoría o nivel de competencia es obligatoria' })
    .max(100, { message: 'La categoría no puede exceder 100 caracteres' })
    .optional()
    .nullable(),
  city: z
    .string({ required_error: 'La ciudad es requerida' })
    .trim()
    .min(2, { message: 'La ciudad debe tener al menos 2 caracteres' })
    .max(60),
  country: z
    .string({ required_error: 'El país es requerido' })
    .trim()
    .min(2, { message: 'El país debe tener al menos 2 caracteres' })
    .max(60),
  websiteOrSocial: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .refine((val) => !val || val === '' || /^https?:\/\/.+/i.test(val), {
      message: 'El enlace oficial debe ser una URL válida comenzando con http:// o https://',
    })
    .transform((val) => (val && val.trim() !== '' ? val.trim() : null)),
  contactPhone: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable(),
  bioSummary: z
    .string()
    .trim()
    .max(1000, { message: 'La descripción no puede superar 1000 caracteres' })
    .optional()
    .nullable(),
});
