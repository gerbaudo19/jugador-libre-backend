import { ENV } from '../config/env';
import { logger } from '../utils/logger';

export interface ExtractedTrialData {
  title: string;
  clubName: string;
  offerType: 'prueba' | 'oferta_club' | 'staff';
  staffDepartment: string;
  targetGender: 'masculino' | 'femenino' | 'mixto';
  positionSought: string;
  minAge: number;
  maxAge: number;
  preferredFoot: 'Derecha' | 'Izquierda' | 'Ambidiestro' | 'Cualquiera';
  compensationType: 'sueldo' | 'hospedaje' | 'viaticos' | 'amateur';
  applicationType: 'in_app' | 'whatsapp' | 'email' | 'google_form' | 'in_person';
  locationCity: string;
  locationState: string;
  locationCountry: string;
  locationAddress: string;
  deadline: string;
  description: string;
  contactPhone: string;
  contactEmail: string;
  applicationUrl: string;
  extractionMode: 'gemini-vision' | 'deterministic';
}

export interface ExtractTrialInput {
  caption?: string;
  imageBase64?: string;
  imageMimeType?: string;
  sourceUrl?: string;
}

const KNOWN_CITIES: Array<{ pattern: RegExp; city: string; state: string; country: string }> = [
  { pattern: /\b(caba|capital federal|palermo|caballito|bajo flores|bajo belgrano|nuñez|nunez|boedo|la boca|mataderos|villa crespo|linier)\b/i, city: 'Ciudad Autónoma de Buenos Aires', state: 'Ciudad Autónoma de Buenos Aires', country: 'Argentina' },
  { pattern: /\b(buenos aires|ezeiza|la plata|avellaneda|lanús|lanus|quilmes|banfield|san justo|la matanza|morón|moron|tigre|pilar|san isidro|vicente lópez|lomas|mar del plata|bahía blanca)\b/i, city: 'La Plata', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\brosario\b/i, city: 'Rosario', state: 'Santa Fe', country: 'Argentina' },
  { pattern: /\bsanta fe\b/i, city: 'Santa Fe', state: 'Santa Fe', country: 'Argentina' },
  { pattern: /\bc[oó]rdoba\b/i, city: 'Córdoba', state: 'Córdoba', country: 'Argentina' },
  { pattern: /\bmendoza\b/i, city: 'Mendoza', state: 'Mendoza', country: 'Argentina' },
  { pattern: /\btucum[aá]n\b/i, city: 'San Miguel de Tucumán', state: 'Tucumán', country: 'Argentina' },
  { pattern: /\bmontevideo\b/i, city: 'Montevideo', state: 'Montevideo', country: 'Uruguay' },
  { pattern: /\b(cdmx|ciudad de m[eé]xico|guadalajara|monterrey|puebla|toluca|tijuana|quer[eé]taro)\b/i, city: 'Ciudad de México', state: 'Ciudad de México', country: 'México' },
  { pattern: /\b(madrid|barcelona|valencia|sevilla|m[aá]laga|bilbao)\b/i, city: 'Madrid', state: 'Madrid', country: 'España' },
  { pattern: /\bsantiago\b/i, city: 'Santiago', state: 'Región Metropolitana', country: 'Chile' },
  { pattern: /\bbogot[aá]\b|\bmedell[ií]n\b|\bcali\b/i, city: 'Bogotá', state: 'Cundinamarca', country: 'Colombia' },
];

function defaultFutureDeadline(daysAhead = 14): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function detectAges(text: string): { minAge: number; maxAge: number } {
  const currentYear = new Date().getFullYear();
  const years = Array.from(text.matchAll(/\b(199\d|200\d|201[0-5])\b/g))
    .map((m) => parseInt(m[1], 10))
    .filter((y) => y >= currentYear - 40 && y <= currentYear - 11);

  if (years.length > 0) {
    const oldestYear = Math.min(...years);
    const youngestYear = Math.max(...years);
    const minAge = Math.max(12, Math.min(45, currentYear - youngestYear));
    const maxAge = Math.max(minAge, Math.min(50, currentYear - oldestYear));
    return { minAge, maxAge };
  }

  const subMatches = Array.from(text.matchAll(/\bsub[\s-]?(\d{2})\b/gi)).map((m) =>
    parseInt(m[1], 10)
  );
  if (subMatches.length > 0) {
    const minSub = Math.min(...subMatches);
    const maxSub = Math.max(...subMatches);
    return {
      minAge: Math.max(12, minSub - 2),
      maxAge: Math.min(35, maxSub),
    };
  }

  return { minAge: 15, maxAge: 23 };
}

function detectPositionAndType(text: string): {
  offerType: 'prueba' | 'oferta_club' | 'staff';
  positionSought: string;
} {
  const lower = text.toLowerCase();
  if (/\b(director t[eé]cnico|entrenador|preparador f[ií]sico|analista de video|utilero|kinesi[oó]logo)\b/i.test(lower)) {
    if (lower.includes('preparador')) return { offerType: 'staff', positionSought: 'Preparador Físico' };
    if (lower.includes('arqueros')) return { offerType: 'staff', positionSought: 'Entrenador de Arqueros' };
    if (lower.includes('utilero')) return { offerType: 'staff', positionSought: 'Utilero / Logística Deportiva' };
    if (lower.includes('analista')) return { offerType: 'staff', positionSought: 'Analista de Video / Táctico' };
    return { offerType: 'staff', positionSought: 'Director Técnico (DT)' };
  }

  const offerType: 'prueba' | 'oferta_club' =
    /\b(contrato|sueldo|refuerzo|fichaje|buscamos jugador)\b/i.test(lower) &&
    !/\b(prueba abierta|visor[ií]a|captaci[oó]n)\b/i.test(lower)
      ? 'oferta_club'
      : 'prueba';

  if (/\barquero\b|\bportero\b/i.test(lower) && !/\btodas las posiciones\b/i.test(lower)) {
    return { offerType, positionSought: 'Arquero' };
  }
  if (/\bdelantero\b|\bnueve\b/i.test(lower)) return { offerType, positionSought: 'Delantero Centro' };
  if (/\bdefensor central\b|\bmarcador central\b|\bzaguero\b/i.test(lower)) return { offerType, positionSought: 'Marcador Central' };
  if (/\blateral\b/i.test(lower)) return { offerType, positionSought: 'Lateral Derecho' };
  if (/\bvolante\b|\bmediocampista\b/i.test(lower)) return { offerType, positionSought: 'Volante Mixto' };

  return { offerType, positionSought: 'Todas las posiciones (Prueba abierta)' };
}

function detectCompensation(text: string): 'sueldo' | 'hospedaje' | 'viaticos' | 'amateur' {
  const lower = text.toLowerCase();
  if (/\b(sueldo|salario|contrato remunerado)\b/i.test(lower)) return 'sueldo';
  if (/\b(pensi[oó]n|hospedaje|alojamiento|casa club)\b/i.test(lower)) return 'hospedaje';
  if (/\b(vi[aá]ticos|transporte cubierto)\b/i.test(lower)) return 'viaticos';
  return 'amateur';
}

function detectContact(text: string, sourceUrl?: string) {
  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const waMatch = text.match(/(?:\+\d{1,3}(?:[\s-]?\d{1,4}){2,4})|(?:\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{4})/);
  let phone = '';
  if (waMatch) {
    const digits = waMatch[0].replace(/[^\d]/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      phone = waMatch[0].trim().startsWith('+') ? `+${digits}` : `+549${digits.replace(/^0+/, '')}`;
    }
  }
  const urlMatch = text.match(/https?:\/\/[^\s)]+/i);
  return {
    contactEmail: emailMatch ? emailMatch[0] : '',
    contactPhone: phone,
    applicationUrl: urlMatch ? urlMatch[0] : (sourceUrl || ''),
  };
}

function detectLocation(text: string) {
  for (const entry of KNOWN_CITIES) {
    if (entry.pattern.test(text)) {
      return {
        locationCity: entry.city,
        locationState: entry.state,
        locationCountry: entry.country,
      };
    }
  }
  return {
    locationCity: 'Buenos Aires',
    locationState: 'Buenos Aires',
    locationCountry: 'Argentina',
  };
}

function detectClubName(text: string): string {
  const clubMatch = text.match(
    /(?:club\s+atl[eé]tico|c\.?\s*a\.?|club|deportivo|social\s+y\s+deportivo|academia|ceffo)\s+[A-ZÁÉÍÓÚÑ][a-zA-ZÁÉÍÓÚáéíóúñÑ0-9\s]{2,35}/
  );
  if (clubMatch) {
    return clubMatch[0].trim().replace(/[\n.,;:!]+$/, '');
  }
  const firstLine = text
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length >= 4 && l.length <= 60);
  return firstLine || 'Club / Institución Deportiva';
}

export function extractTrialDeterministically(
  caption: string,
  sourceUrl?: string
): ExtractedTrialData {
  const cleanCaption = (caption || '').trim();
  const { minAge, maxAge } = detectAges(cleanCaption);
  const { offerType, positionSought } = detectPositionAndType(cleanCaption);
  const compensationType = detectCompensation(cleanCaption);
  const loc = detectLocation(cleanCaption);
  const contact = detectContact(cleanCaption, sourceUrl);
  const clubName = detectClubName(cleanCaption);

  const addrMatch = cleanCaption.match(/(?:predio|direcci[oó]n|sede|av\.|avenida|calle)\s*:?\s*([^\n]{5,90})/i);
  const locationAddress = addrMatch ? addrMatch[1].trim() : '';

  const staffDepartment =
    offerType === 'staff'
      ? /kinesi|m[eé]dic|nutri|psic[oó]log/i.test(cleanCaption)
        ? 'Departamento Médico y Rendimiento (Cuerpo Médico)'
        : /utiler|delegado|chofer|canchero|greenkeeper/i.test(cleanCaption)
        ? 'Logística y Soporte Operativo'
        : /scout|ojeador|visor|data/i.test(cleanCaption)
        ? 'Captación y Gestión de Talentos (Scouting)'
        : 'Cuerpo Técnico y Dirección Deportiva'
      : '';

  const applicationType: ExtractedTrialData['applicationType'] =
    /forms\.gle|docs\.google\.com\/forms|typeform|jotform|formulario/i.test(
      `${cleanCaption} ${contact.applicationUrl}`
    )
      ? 'google_form'
      : contact.contactPhone
      ? 'whatsapp'
      : contact.contactEmail
      ? 'email'
      : offerType === 'prueba' || Boolean(locationAddress)
      ? 'in_person'
      : 'in_app';

  const titlePrefix =
    offerType === 'staff'
      ? `Búsqueda de ${positionSought}`
      : offerType === 'oferta_club'
      ? `Incorporación ${positionSought}`
      : 'Prueba de jugadores';

  const rawTitle = `${titlePrefix} – ${clubName}`.slice(0, 115);

  const description =
    cleanCaption.length >= 40
      ? cleanCaption
      : `Convocatoria deportiva publicada por ${clubName} para ${positionSought} (edades ${minAge} a ${maxAge} años) en ${loc.locationCity}, ${loc.locationCountry}.`;

  const targetGender: ExtractedTrialData['targetGender'] =
    offerType === 'staff'
      ? 'mixto'
      : /\b(fútbol\s+femenino|futbol\s+femenino|jugadoras|femenin[oa]s?|damas|sub-\d+\s+fem)/i.test(cleanCaption)
      ? 'femenino'
      : 'masculino';

  return {
    title: rawTitle,
    clubName,
    offerType,
    staffDepartment,
    targetGender,
    positionSought,
    minAge,
    maxAge,
    preferredFoot: 'Cualquiera',
    compensationType,
    applicationType,
    locationCity: loc.locationCity,
    locationState: loc.locationState,
    locationCountry: loc.locationCountry,
    locationAddress,
    deadline: defaultFutureDeadline(14),
    description,
    contactPhone: contact.contactPhone,
    contactEmail: contact.contactEmail,
    applicationUrl: contact.applicationUrl,
    extractionMode: 'deterministic',
  };
}

export async function extractTrialFromFlyerAndCaption(
  input: ExtractTrialInput
): Promise<ExtractedTrialData> {
  const caption = (input.caption || '').trim();
  const hasImage = Boolean(input.imageBase64 && input.imageMimeType);

  if (!caption && !hasImage) {
    const err: any = new Error(
      'Debes adjuntar la imagen del flyer o pegar la descripción de la convocatoria.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (ENV.GEMINI_API_KEY) {
    try {
      const currentYear = new Date().getFullYear();
      const prompt = `Eres un experto en scouting y convocatorias de fútbol. Analiza la imagen del flyer (si existe) y el texto/caption adjunto de Instagram u otra red.
Extrae TODOS los datos reales y devuelve EXCLUSIVAMENTE un objeto JSON válido con estas claves exactas:
{
  "title": "Título claro <= 110 chars (ej: Prueba de jugadores juveniles – Club X – Cat. 2007 a 2011)",
  "clubName": "Nombre del club o academia",
  "offerType": "prueba" | "oferta_club" | "staff",
  "staffDepartment": "Solo si offerType es staff: 'Cuerpo Técnico y Dirección Deportiva' | 'Departamento Médico y Rendimiento (Cuerpo Médico)' | 'Logística y Soporte Operativo' | 'Captación y Gestión de Talentos (Scouting)', sino vacío",
  "targetGender": "Si offerType es 'staff' usa 'mixto'. Si la convocatoria menciona fútbol femenino, jugadoras, damas o categorías femeninas usa 'femenino'. En caso contrario usa 'masculino'",
  "positionSought": "Si es prueba abierta usa 'Todas las posiciones (Prueba abierta)'. Si busca puesto específico usa uno de: 'Arquero', 'Marcador Central', 'Lateral Derecho', 'Lateral Izquierdo', 'Volante Central / Defensivo', 'Volante Mixto', 'Enganche / Mediapunta', 'Extremo Derecho', 'Extremo Izquierdo', 'Delantero Centro', 'Segundo Delantero'. Si es staff usa el cargo exacto.",
  "minAge": número entero (12..50; si dice categorías por año ej. 2007 a 2011, calcula edad usando año actual ${currentYear}),
  "maxAge": número entero (>= minAge),
  "preferredFoot": "Derecha" | "Izquierda" | "Ambidiestro" | "Cualquiera",
  "compensationType": "sueldo" | "hospedaje" | "viaticos" | "amateur",
  "applicationType": "whatsapp" (si hay número de WhatsApp) | "email" (si pide enviar CV por correo) | "google_form" (si hay formulario externo o link de inscripción) | "in_person" (si es presencial en predio sin WhatsApp/Email/Form) | "in_app",
  "locationCity": "Localidad o ciudad exacta (ej: La Plata, Rosario, Córdoba, Ciudad Autónoma de Buenos Aires)",
  "locationState": "Provincia o Estado exacto sin paréntesis extra (ej: Buenos Aires, Ciudad Autónoma de Buenos Aires, Santa Fe, Córdoba, Mendoza)",
  "locationCountry": "País (ej: Argentina, México, España, Uruguay, Chile, Colombia)",
  "locationAddress": "Predio, estadio, cancha o dirección exacta que figure en el flyer/texto (ej: Predio Tita Mattiussi, Av. Mitre 470)",
  "deadline": "YYYY-MM-DD (fecha límite futura; si no figura, usa ${defaultFutureDeadline(14)})",
  "description": "Descripción ordenada y completa en español con 📅 Días y horarios, 📍 Sede y 📋 Requisitos extraídos del flyer y texto",
  "contactPhone": "WhatsApp internacional si figura (ej +54911...), sino vacío",
  "contactEmail": "Email si figura, sino vacío",
  "applicationUrl": "${input.sourceUrl || ''}"
}

TEXTO / CAPTION:
${caption || '(Sin texto adicional, leer directamente del flyer)'}`;

      const parts: any[] = [{ text: prompt }];
      if (hasImage && input.imageBase64 && input.imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: input.imageMimeType,
            data: input.imageBase64,
          },
        });
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${ENV.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (res.ok) {
        const json: any = await res.json();
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          const fallback = extractTrialDeterministically(caption, input.sourceUrl);
          return {
            ...fallback,
            ...parsed,
            minAge: Math.max(12, Math.min(50, Number(parsed.minAge) || fallback.minAge)),
            maxAge: Math.max(
              Math.max(12, Math.min(50, Number(parsed.minAge) || fallback.minAge)),
              Math.min(55, Number(parsed.maxAge) || fallback.maxAge)
            ),
            extractionMode: 'gemini-vision',
          };
        }
      }
    } catch (err) {
      logger.warn('[TrialExtractor] Fallback a parser determinista tras error en Gemini Vision', {
        error: String(err),
      });
    }
  }

  return extractTrialDeterministically(caption, input.sourceUrl);
}
