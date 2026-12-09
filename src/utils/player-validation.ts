import { z } from 'zod';
import { validateAndCleanVideoUrl } from './video-validator';

export function calculateAge(birthDateStr: string): number {
  const birthDate = new Date(birthDateStr);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

const SENSITIVE_MEDICAL_PATTERNS: RegExp[] = [
  /\bhistoria\s+cl[ií]nica\b/i,
  /\bgrupo\s+sangu[ií]neo\b/i,
  /\bserolog[ií]a\b/i,
  /\b(vih|hiv\s+positivo|hepatitis\s+[bc])\b/i,
  /\bcertificado\s+de\s+discapacidad\b/i,
  /\bdiagn[oó]stico\s+(m[eé]dico|psiqui[aá]trico|cl[ií]nico)\b/i,
  /\btratamiento\s+(oncol[oó]gico|psiqui[aá]trico|farmacol[oó]gico)\b/i,
];

export function containsSensitiveMedicalData(text?: string | null): boolean {
  if (!text) return false;
  return SENSITIVE_MEDICAL_PATTERNS.some((regex) => regex.test(text));
}

const BLOCKED_URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'cutt.ly',
  'rb.gy',
]);

function createSafeSocialUrlSchema(allowedHosts: string[] | null, fieldLabel: string) {
  return z
    .string()
    .trim()
    .max(255, { message: `${fieldLabel} no puede superar los 255 caracteres` })
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || !val.trim()) return null;
      return val.trim();
    })
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const parsed = new URL(val);
          if (parsed.protocol !== 'https:') return false;
          const host = parsed.hostname.toLowerCase();
          if (!host.includes('.')) return false;
          if (BLOCKED_URL_SHORTENERS.has(host)) return false;
          if (!allowedHosts || allowedHosts.length === 0) return true;
          return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
        } catch {
          return false;
        }
      },
      {
        message: allowedHosts?.length
          ? `${fieldLabel} debe ser un enlace https:// válido (${allowedHosts[0]})`
          : `${fieldLabel} debe ser un enlace https:// válido`,
      }
    );
}

export const savePlayerProfileSchema = z
  .object({
    firstName: z.string().trim().min(2, { message: 'El nombre debe tener al menos 2 caracteres' }),
    lastName: z.string().trim().min(2, { message: 'El apellido debe tener al menos 2 caracteres' }),
    gender: z.enum(['masculino', 'femenino']).optional().default('masculino'),
    birthDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de nacimiento debe tener formato AAAA-MM-DD' })
      .refine(
        (dateStr) => {
          const birth = new Date(dateStr);
          if (isNaN(birth.getTime())) return false;
          const age = new Date().getFullYear() - birth.getFullYear();
          return age >= 12 && age <= 75;
        },
        { message: 'La edad calculada debe estar entre 12 y 75 años' }
      ),
    primaryPosition: z.string().trim().min(2, { message: 'Debe seleccionar una posición o rol principal' }),
    secondaryPosition: z.string().trim().optional().nullable(),
    preferredFoot: z
      .enum(['Derecha', 'Izquierda', 'Ambidiestro'], {
        errorMap: () => ({ message: 'Debe seleccionar pie hábil: Derecha, Izquierda o Ambidiestro' }),
      })
      .optional()
      .nullable(),
    heightCm: z
      .number({ invalid_type_error: 'La altura debe ser un número entero' })
      .int()
      .min(130, { message: 'La altura mínima permitida es 130 cm' })
      .max(220, { message: 'La altura máxima permitida es 220 cm' })
      .optional()
      .nullable(),
    weightKg: z
      .number({ invalid_type_error: 'El peso debe ser un número entero' })
      .int()
      .min(40, { message: 'El peso mínimo permitido es 40 kg' })
      .max(130, { message: 'El peso máximo permitido es 130 kg' })
      .optional()
      .nullable(),
    staffDepartment: z.string().trim().max(100).optional().nullable(),
    licensesCredentials: z.string().trim().max(300).optional().nullable(),
    toolsSoftware: z.string().trim().max(300).optional().nullable(),
    linkedinUrl: z.string().trim().max(255).optional().nullable(),
    websiteUrl: z.string().trim().max(255).optional().nullable(),
    portfolioUrl: z.string().trim().max(255).optional().nullable(),
    instagramUrl: createSafeSocialUrlSchema(['instagram.com'], 'Instagram'),
    tiktokUrl: createSafeSocialUrlSchema(['tiktok.com'], 'TikTok'),
    youtubeUrl: createSafeSocialUrlSchema(['youtube.com', 'youtu.be'], 'YouTube'),
    xUrl: createSafeSocialUrlSchema(['x.com', 'twitter.com'], 'X (Twitter)'),
    statsProfileUrl: createSafeSocialUrlSchema(
      null,
      'Perfil estadístico o web externa'
    ),
    nationality: z.string().trim().min(2, { message: 'La nacionalidad es requerida' }),
    currentCity: z.string().trim().optional().transform((v) => (v && v.length >= 2 ? v : 'A especificar')),
    currentState: z.string().trim().max(120).optional().nullable(),
    currentCountry: z.string().trim().min(2, { message: 'El país de residencia es requerido' }),
    currentAddress: z.string().trim().max(255).optional().nullable(),
    hasEuPassport: z.boolean().optional().default(false),
    canRelocate: z.boolean().optional().default(false),
    phoneWhatsapp: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{6,14}$/, {
        message: 'Ingresa un número válido con el código de país (ej: +5491112345678)',
      })
      .optional()
      .nullable()
      .or(z.literal('')),
    bioSummary: z
      .string()
      .trim()
      .max(600, { message: 'La biografía no puede superar los 600 caracteres' })
      .optional()
      .nullable(),
    isActiveSearch: z.boolean().optional().default(true),
    guardianConsent: z.boolean().optional(),
    guardianName: z.string().trim().max(120).optional().nullable(),
    guardianDni: z.string().trim().max(30).optional().nullable(),
    guardianRelationship: z.string().trim().max(40).optional().nullable(),
    consentDirectoryVisibility: z.boolean().optional().default(true),
    consentClubNotifications: z.boolean().optional().default(true),
    consentImageRights: z.boolean().optional().default(true),
    consentDirectWhatsapp: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (
      data.secondaryPosition &&
      data.secondaryPosition.trim().toLowerCase() === data.primaryPosition.trim().toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['secondaryPosition'],
        message: 'La posición secundaria no puede ser idéntica a la principal',
      });
    }

    const age = calculateAge(data.birthDate);

    if (data.guardianConsent === false && age < 18) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['guardianConsent'],
        message: 'Para futbolistas menores de 18 años es obligatorio el consentimiento del padre, madre o tutor legal',
      });
    }

    if (age < 16 && data.guardianName !== undefined && data.guardianName !== null) {
      if (data.guardianName.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['guardianName'],
          message:
            'Para menores de 16 años debe indicar el nombre y apellido completo del padre, madre o tutor legal',
        });
      }
    }

    if (age < 16 && data.guardianDni !== undefined && data.guardianDni !== null) {
      if (!/^[0-9A-Za-z.\-]{6,20}$/.test(data.guardianDni.trim())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['guardianDni'],
          message:
            'Para menores de 16 años debe ingresar un DNI o documento válido del padre, madre o tutor legal',
        });
      }
    }

    if (containsSensitiveMedicalData(data.bioSummary)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bioSummary'],
        message:
          'Por tu seguridad y privacidad, no publiques historias clínicas, serologías ni diagnósticos médicos en tu perfil público.',
      });
    }

    if (data.consentImageRights === false) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['consentImageRights'],
        message:
          'Es necesario autorizar la exhibición deportiva de tu imagen dentro de la plataforma para publicar tu ficha.',
      });
    }
  });

export const saveExperienceSchema = z
  .object({
    clubName: z.string().trim().min(2, { message: 'El nombre del club debe tener al menos 2 caracteres' }),
    divisionCategory: z.string().trim().min(2, { message: 'La categoría o división es requerida' }),
    startYear: z
      .number()
      .int()
      .min(1980, { message: 'El año de inicio debe ser 1980 o posterior' })
      .max(new Date().getFullYear() + 1, { message: 'Año de inicio inválido' }),
    endYear: z
      .number()
      .int()
      .min(1980)
      .max(new Date().getFullYear() + 1)
      .optional()
      .nullable(),
    isCurrent: z.boolean().optional().default(false),
    achievementsNotes: z
      .string()
      .trim()
      .max(300, { message: 'Las notas no pueden superar 300 caracteres' })
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (!data.isCurrent && data.endYear && data.endYear < data.startYear) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endYear'],
        message: 'El año de finalización no puede ser anterior al año de inicio',
      });
    }

    if (containsSensitiveMedicalData(data.achievementsNotes)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['achievementsNotes'],
        message:
          'Por tu seguridad y privacidad, no incluyas historias clínicas ni diagnósticos médicos en las notas públicas.',
      });
    }
  });

export const saveVideoLinkSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, { message: 'El título del video debe tener al menos 2 caracteres' })
    .max(80, { message: 'El título del video no puede superar 80 caracteres' }),
  url: z
    .string()
    .trim()
    .min(1, { message: 'La URL del video es obligatoria' })
    .refine(
      (val) => {
        try {
          validateAndCleanVideoUrl(val);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'URL inválida. Debe ser un enlace HTTPS de YouTube, Vimeo o Google Drive (/file/d/...)' }
    ),
  isFeatured: z.boolean().optional().default(false),
});
