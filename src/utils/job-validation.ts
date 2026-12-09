import { z } from 'zod';

export const compensationTypeEnum = z.enum(['sueldo', 'viaticos', 'hospedaje', 'amateur'], {
  errorMap: () => ({
    message: 'Debe seleccionar una condición económica válida: Contrato/Sueldo, Viáticos cubiertos, Hospedaje/Pensión o Solo deportivo/Amateur',
  }),
});

export const preferredFootEnum = z.enum(['Cualquiera', 'Derecha', 'Izquierda', 'Ambidiestro'], {
  errorMap: () => ({
    message: 'Pierna hábil preferida no válida',
  }),
});

export const jobOfferStatusEnum = z.enum(['active', 'paused', 'closed'], {
  errorMap: () => ({
    message: 'Estado de oferta no válido: active, paused o closed',
  }),
});

export const jobOfferTypeEnum = z.enum(['prueba', 'oferta_club', 'staff'], {
  errorMap: () => ({
    message: 'Tipo de publicación no válido: prueba, oferta_club o staff',
  }),
});

export const applicationActionTypeEnum = z.enum(
  ['in_app', 'google_form', 'whatsapp', 'email', 'in_person'],
  {
    errorMap: () => ({
      message: 'Modalidad de postulación no válida',
    }),
  }
);

const optionalHttpUrlSchema = z
  .preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z
      .string()
      .trim()
      .max(2048, { message: 'La URL no puede superar los 2048 caracteres' })
      .refine((val) => /^https?:\/\/.+/i.test(val), {
        message: 'La URL debe comenzar con http:// o https://',
      })
      .optional()
      .nullable()
  );

const optionalEmailSchema = z
  .preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z
      .string()
      .trim()
      .max(120, { message: 'El correo no puede superar los 120 caracteres' })
      .email({ message: 'Debe ingresar un correo electrónico válido' })
      .optional()
      .nullable()
  );

const optionalShortTextSchema = (maxLen: number) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.string().trim().max(maxLen).optional().nullable()
  );

const optionalDeadlineSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha límite debe tener formato AAAA-MM-DD' })
    .optional()
    .nullable()
);

export const createJobOfferSchema = z
  .object({
    title: z
      .string({ required_error: 'El título de la búsqueda es obligatorio' })
      .trim()
      .min(5, { message: 'El título debe tener al menos 5 caracteres' })
      .max(120, { message: 'El título no puede superar los 120 caracteres' }),
    description: z
      .string({ required_error: 'La descripción del puesto es obligatoria' })
      .trim()
      .min(20, { message: 'La descripción debe tener al menos 20 caracteres' })
      .max(4000, { message: 'La descripción no puede superar 4000 caracteres' }),
    positionSought: z
      .string({ required_error: 'La posición o rol deportivo es requerido' })
      .trim()
      .min(2, { message: 'Debe especificar la posición o rol requerido' })
      .max(100, { message: 'La posición no puede superar los 100 caracteres' }),
    minAge: z
      .number({ invalid_type_error: 'La edad mínima debe ser un número entero' })
      .int()
      .min(5, { message: 'La edad mínima debe ser al menos 5 años' })
      .max(75, { message: 'La edad mínima no puede ser mayor a 75 años' }),
    maxAge: z
      .number({ invalid_type_error: 'La edad máxima debe ser un número entero' })
      .int()
      .min(5, { message: 'La edad máxima debe ser al menos 5 años' })
      .max(75, { message: 'La edad máxima permitida es 75 años' }),
    preferredFoot: preferredFootEnum.optional().default('Cualquiera'),
    locationCity: z
      .string({ required_error: 'La ciudad de la convocatoria es requerida' })
      .trim()
      .min(2, { message: 'La ciudad debe tener al menos 2 caracteres' })
      .max(150, { message: 'La ciudad o lugar no puede superar los 150 caracteres' }),
    locationCountry: z
      .string({ required_error: 'El país de la convocatoria es requerido' })
      .trim()
      .min(2, { message: 'El país debe tener al menos 2 caracteres' })
      .max(150, { message: 'El país no puede superar los 150 caracteres' }),
    locationState: optionalShortTextSchema(150),
    locationAddress: optionalShortTextSchema(255),
    compensationType: compensationTypeEnum,
    offerType: jobOfferTypeEnum.optional(),
    targetGender: z.enum(['masculino', 'femenino', 'mixto']).optional(),
    staffDepartment: optionalShortTextSchema(100),
    applicationType: applicationActionTypeEnum.optional(),
    applicationUrl: optionalHttpUrlSchema,
    contactWhatsapp: optionalShortTextSchema(60),
    contactEmail: optionalEmailSchema,
    flyerImageUrl: optionalHttpUrlSchema,
    deadline: optionalDeadlineSchema,
  })
  .refine((data) => data.maxAge >= data.minAge, {
    message: 'La edad máxima debe ser mayor o igual a la edad mínima',
    path: ['maxAge'],
  });

export const updateJobOfferSchema = z
  .object({
    title: z.string().trim().min(5).max(120).optional(),
    description: z.string().trim().min(20).max(4000).optional(),
    positionSought: z.string().trim().min(2).max(100).optional(),
    minAge: z.number().int().min(5).max(75).optional(),
    maxAge: z.number().int().min(5).max(75).optional(),
    preferredFoot: preferredFootEnum.optional(),
    locationCity: z.string().trim().min(2).max(150).optional(),
    locationCountry: z.string().trim().min(2).max(150).optional(),
    locationState: optionalShortTextSchema(150),
    locationAddress: optionalShortTextSchema(255),
    compensationType: compensationTypeEnum.optional(),
    offerType: jobOfferTypeEnum.optional(),
    targetGender: z.enum(['masculino', 'femenino', 'mixto']).optional(),
    staffDepartment: optionalShortTextSchema(100),
    applicationType: applicationActionTypeEnum.optional(),
    applicationUrl: optionalHttpUrlSchema,
    contactWhatsapp: optionalShortTextSchema(60),
    contactEmail: optionalEmailSchema,
    flyerImageUrl: optionalHttpUrlSchema,
    status: jobOfferStatusEnum.optional(),
    deadline: optionalDeadlineSchema,
  })
  .refine(
    (data) =>
      data.minAge === undefined ||
      data.maxAge === undefined ||
      data.maxAge >= data.minAge,
    {
      message: 'La edad máxima debe ser mayor o igual a la edad mínima',
      path: ['maxAge'],
    }
  );
