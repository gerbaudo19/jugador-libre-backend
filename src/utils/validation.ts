import { z } from 'zod';

// Contraseña: Mínimo 8 caracteres, al menos 1 mayúscula y al menos 1 número (CA 1.1.2)
const passwordRegex = /^(?=.*[A-Z])(?=.*\d).{8,}$/;

export const passwordValidation = z
  .string({ required_error: 'La contraseña es requerida' })
  .min(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  .regex(passwordRegex, {
    message: 'La contraseña debe contener al menos 1 letra mayúscula y 1 número',
  });

export const registerSchema = z
  .object({
    role: z.enum(['player', 'scout', 'staff', 'advertiser'], {
      errorMap: () => ({
        message: 'Debe seleccionar un rol válido (Futbolista, Staff Técnico, Club o Anunciante)',
      }),
    }),
    email: z
      .string({ required_error: 'El correo electrónico es requerido' })
      .trim()
      .email({ message: 'El formato del correo electrónico no es válido' })
      .toLowerCase(),
    password: passwordValidation,
    firstName: z.string().trim().min(2, { message: 'El nombre debe tener al menos 2 caracteres' }).optional(),
    lastName: z.string().trim().min(2, { message: 'El apellido debe tener al menos 2 caracteres' }).optional(),
    organizationName: z.string().trim().min(2, { message: 'El nombre de la entidad debe tener al menos 2 caracteres' }).optional(),
  })
  .superRefine((data, ctx) => {
    // CA 1.1.2: Nombre y Apellido para jugador y staff, o Nombre de Entidad para reclutador
    if (data.role === 'player' || data.role === 'staff') {
      if (!data.firstName || data.firstName.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['firstName'],
          message: `El nombre es obligatorio para el perfil de ${data.role === 'staff' ? 'Staff' : 'Jugador'}`,
        });
      }
      if (!data.lastName || data.lastName.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lastName'],
          message: `El apellido es obligatorio para el perfil de ${data.role === 'staff' ? 'Staff' : 'Jugador'}`,
        });
      }
    } else if (data.role === 'scout' || data.role === 'advertiser') {
      if (!data.organizationName && (!data.firstName || !data.lastName)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['organizationName'],
          message:
            data.role === 'advertiser'
              ? 'El nombre de tu marca o negocio es obligatorio'
              : 'El nombre de la entidad o representante es obligatorio',
        });
      }
    }
  });

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'El correo electrónico es requerido' })
    .trim()
    .email({ message: 'El formato del correo electrónico no es válido' })
    .toLowerCase(),
  password: z
    .string({ required_error: 'La contraseña es requerida' })
    .min(1, { message: 'La contraseña no puede estar vacía' }),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'El correo electrónico es requerido' })
    .trim()
    .email({ message: 'El formato del correo electrónico no es válido' })
    .toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z
    .string({ required_error: 'El token de recuperación es requerido' })
    .min(10, { message: 'Token de recuperación inválido' }),
  password: passwordValidation,
});
