import { createWorker } from 'tesseract.js';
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
  ocrText?: string;
  extractionMode: 'gemini-vision' | 'deterministic';
}

export interface ExtractTrialInput {
  caption?: string;
  imageBase64?: string;
  imageMimeType?: string;
  sourceUrl?: string;
}

const KNOWN_CITIES: Array<{ pattern: RegExp; city: string; state: string; country: string }> = [
  // Argentina
  { pattern: /\b(caba|capital federal|palermo|caballito|bajo flores|bajo belgrano|nu[ñn]ez|boedo|la boca|mataderos|villa crespo|liniers)\b/i, city: 'Ciudad Autónoma de Buenos Aires', state: 'Ciudad Autónoma de Buenos Aires', country: 'Argentina' },
  { pattern: /\b(mar del plata)\b/i, city: 'Mar del Plata', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(bah[ií]a blanca)\b/i, city: 'Bahía Blanca', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(la plata|berisso|ensenada)\b/i, city: 'La Plata', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(avellaneda|sarand[ií]|wilde)\b/i, city: 'Avellaneda', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(lan[uú]s)\b/i, city: 'Lanús', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(banfield|lomas de zamora|temperley)\b/i, city: 'Lomas de Zamora', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(quilmes|berazategui|florencio varela)\b/i, city: 'Quilmes', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(mor[oó]n|ituzaing[oó]|hurlingham|merlo|moreno|san justo|la matanza)\b/i, city: 'Morón', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(tigre|pilar|san isidro|vicente l[oó]pez|escobar)\b/i, city: 'San Isidro', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\b(ezeiza)\b/i, city: 'Ezeiza', state: 'Buenos Aires', country: 'Argentina' },
  { pattern: /\brosario\b/i, city: 'Rosario', state: 'Santa Fe', country: 'Argentina' },
  { pattern: /\bsanta fe\b/i, city: 'Santa Fe', state: 'Santa Fe', country: 'Argentina' },
  { pattern: /\bc[oó]rdoba\b/i, city: 'Córdoba', state: 'Córdoba', country: 'Argentina' },
  { pattern: /\bmendoza\b/i, city: 'Mendoza', state: 'Mendoza', country: 'Argentina' },
  { pattern: /\btucum[aá]n\b/i, city: 'San Miguel de Tucumán', state: 'Tucumán', country: 'Argentina' },
  { pattern: /\bsalta\b/i, city: 'Salta', state: 'Salta', country: 'Argentina' },
  { pattern: /\bneuqu[eé]n\b/i, city: 'Neuquén', state: 'Neuquén', country: 'Argentina' },
  // Uruguay
  { pattern: /\bmontevideo\b/i, city: 'Montevideo', state: 'Montevideo', country: 'Uruguay' },
  { pattern: /\b(maldonado|punta del este|canelones)\b/i, city: 'Canelones', state: 'Canelones', country: 'Uruguay' },
  // México
  { pattern: /\b(cdmx|ciudad de m[eé]xico|mexico city|coyoac[aá]n|iztapalapa)\b/i, city: 'Ciudad de México', state: 'Ciudad de México', country: 'México' },
  { pattern: /\b(guadalajara|zapopan|jalisco)\b/i, city: 'Guadalajara', state: 'Jalisco', country: 'México' },
  { pattern: /\b(monterrey|nuevo le[oó]n)\b/i, city: 'Monterrey', state: 'Nuevo León', country: 'México' },
  { pattern: /\b(puebla|toluca|tijuana|quer[eé]taro|le[oó]n|pachuca)\b/i, city: 'Puebla', state: 'Puebla', country: 'México' },
  // España
  { pattern: /\b(madrid|getafe|legan[eé]s|alcorc[oó]n|fuenlabrada)\b/i, city: 'Madrid', state: 'Madrid', country: 'España' },
  { pattern: /\b(barcelona|hospitalet|badalona|sabadell|catalu[ñn]a)\b/i, city: 'Barcelona', state: 'Cataluña', country: 'España' },
  { pattern: /\b(valencia|sevilla|m[aá]laga|bilbao|zaragoza|alicante|murcia)\b/i, city: 'Valencia', state: 'Comunidad Valenciana', country: 'España' },
  // Chile
  { pattern: /\b(santiago|las condes|maip[uú]|puente alto|providencia)\b/i, city: 'Santiago', state: 'Región Metropolitana', country: 'Chile' },
  { pattern: /\b(valpara[ií]so|vi[ñn]a del mar|concepci[oó]n)\b/i, city: 'Valparaíso', state: 'Valparaíso', country: 'Chile' },
  // Perú
  { pattern: /\b(lima|callao|san isidro|miraflores|surco)\b/i, city: 'Lima', state: 'Lima', country: 'Perú' },
  { pattern: /\b(arequipa|trujillo|cusco)\b/i, city: 'Arequipa', state: 'Arequipa', country: 'Perú' },
  // Colombia
  { pattern: /\b(bogot[aá])\b/i, city: 'Bogotá', state: 'Cundinamarca', country: 'Colombia' },
  { pattern: /\b(medell[ií]n|envigado|antioquia)\b/i, city: 'Medellín', state: 'Antioquia', country: 'Colombia' },
  { pattern: /\b(cali|barranquilla|bucaramanga)\b/i, city: 'Cali', state: 'Valle del Cauca', country: 'Colombia' },
  // Brasil
  { pattern: /\b(s[aã]o paulo|campinas|santos|osasco)\b/i, city: 'São Paulo', state: 'São Paulo', country: 'Brasil' },
  { pattern: /\b(rio de janeiro|niter[oó]i)\b/i, city: 'Río de Janeiro', state: 'Río de Janeiro', country: 'Brasil' },
  { pattern: /\b(belo horizonte|porto alegre|curitiba)\b/i, city: 'Belo Horizonte', state: 'Minas Gerais', country: 'Brasil' },
  // Estados Unidos & Canadá
  { pattern: /\b(miami|orlando|fort lauderdale|florida)\b/i, city: 'Miami', state: 'Florida', country: 'Estados Unidos' },
  { pattern: /\b(los angeles|san diego|california)\b/i, city: 'Los Ángeles', state: 'California', country: 'Estados Unidos' },
  { pattern: /\b(new york|new jersey|texas|houston|dallas|austin|chicago|atlanta)\b/i, city: 'Nueva York', state: 'Nueva York', country: 'Estados Unidos' },
  { pattern: /\b(toronto|vancouver|montreal)\b/i, city: 'Toronto', state: 'Ontario', country: 'Canadá' },
  // Europa (UK, Alemania, Italia, Francia, Portugal)
  { pattern: /\b(london|londres|manchester|birmingham|liverpool|leeds)\b/i, city: 'Londres', state: 'Inglaterra', country: 'Reino Unido' },
  { pattern: /\b(berlin|berl[ií]n|munich|m[uú]nich|bochum|dortmund|frankfurt|hamburg)\b/i, city: 'Berlín', state: 'Berlín', country: 'Alemania' },
  { pattern: /\b(milan|mil[aá]n|roma|rome|turin|torino|napoles|napoli)\b/i, city: 'Milán', state: 'Lombardía', country: 'Italia' },
  { pattern: /\b(paris|par[ií]s|lyon|marseille|marsella)\b/i, city: 'París', state: 'Île-de-France', country: 'Francia' },
  { pattern: /\b(lisboa|lisbon|porto|oporto|braga)\b/i, city: 'Lisboa', state: 'Lisboa', country: 'Portugal' },
];

const COUNTRY_SIGNALS: Array<{
  pattern: RegExp;
  tld?: RegExp;
  country: string;
  defaultCity: string;
  dialPrefix: string;
}> = [
  { pattern: /\b(m[eé]xico|mexico|liga mx|liga tdp|visor[ií]as)\b/i, tld: /\.mx\b/i, country: 'México', defaultCity: 'Ciudad de México', dialPrefix: '+52' },
  { pattern: /\b(espa[ñn]a|spain|rfef|tercera federaci[oó]n|divisi[oó]n de honor)\b/i, tld: /\.es\b/i, country: 'España', defaultCity: 'Madrid', dialPrefix: '+34' },
  { pattern: /\b(chile|anfp|anfa)\b/i, tld: /\.cl\b/i, country: 'Chile', defaultCity: 'Santiago', dialPrefix: '+56' },
  { pattern: /\b(per[uú]|peru|fpf|copa federaci[oó]n)\b/i, tld: /\.pe\b/i, country: 'Perú', defaultCity: 'Lima', dialPrefix: '+51' },
  { pattern: /\b(colombia|dimayor|dif[uú]tbol|veedur[ií]as?)\b/i, tld: /\.co\b/i, country: 'Colombia', defaultCity: 'Bogotá', dialPrefix: '+57' },
  { pattern: /\b(uruguay|auf|ofi|aspirantados?)\b/i, tld: /\.uy\b/i, country: 'Uruguay', defaultCity: 'Montevideo', dialPrefix: '+598' },
  { pattern: /\b(brasil|brazil|peneira|avalia[çc][aã]o t[eé]cnica|categorias de base)\b/i, tld: /\.br\b/i, country: 'Brasil', defaultCity: 'São Paulo', dialPrefix: '+55' },
  { pattern: /\b(estados unidos|united states|usa|usl|mls next|college showcase|id camp|tryouts?)\b/i, tld: /\.us\b/i, country: 'Estados Unidos', defaultCity: 'Miami', dialPrefix: '+1' },
  { pattern: /\b(reino unido|united kingdom|england|inglaterra|non-league|open trial|football trials?)\b/i, tld: /\.uk\b/i, country: 'Reino Unido', defaultCity: 'Londres', dialPrefix: '+44' },
  { pattern: /\b(alemania|germany|deutschland|oberliga|regionalliga)\b/i, tld: /\.de\b/i, country: 'Alemania', defaultCity: 'Berlín', dialPrefix: '+49' },
  { pattern: /\b(italia|italy|serie d|eccellenza|promozione)\b/i, tld: /\.it\b/i, country: 'Italia', defaultCity: 'Milán', dialPrefix: '+39' },
  { pattern: /\b(francia|france|national 2|national 3|d[eé]tection)\b/i, tld: /\.fr\b/i, country: 'Francia', defaultCity: 'París', dialPrefix: '+33' },
  { pattern: /\b(portugal|campeonato de portugal|capta[çc][oõ]es)\b/i, tld: /\.pt\b/i, country: 'Portugal', defaultCity: 'Lisboa', dialPrefix: '+351' },
  { pattern: /\b(argentina|afa|federal a|primera nacional|buenos aires)\b/i, tld: /\.ar\b/i, country: 'Argentina', defaultCity: 'Buenos Aires', dialPrefix: '+549' },
];

const MONTHS_MAP: Record<string, number> = {
  enero: 1, jan: 1, january: 1, janeiro: 1,
  febrero: 2, feb: 2, february: 2, fevereiro: 2,
  marzo: 3, mar: 3, march: 3, 'março': 3,
  abril: 4, apr: 4, april: 4,
  mayo: 5, may: 5, maio: 5,
  junio: 6, jun: 6, june: 6, junho: 6,
  julio: 7, jul: 7, july: 7, julho: 7,
  agosto: 8, aug: 8, august: 8,
  septiembre: 9, setiembre: 9, sep: 9, sept: 9, september: 9, setembro: 9,
  octubre: 10, oct: 10, october: 10, outubro: 10,
  noviembre: 11, nov: 11, november: 11, novembro: 11,
  diciembre: 12, dec: 12, december: 12, dezembro: 12,
};

function defaultFutureDeadline(daysAhead = 14): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function detectDeadlineFromText(text: string): string {
  const now = new Date();
  const currentYear = now.getFullYear();

  // 1) DD/MM/YYYY or DD-MM-YYYY
  const fullNumeric = text.match(/\b(3[01]|[12]\d|0?[1-9])[\/\-](1[0-2]|0?[1-9])[\/\-](202\d)\b/);
  if (fullNumeric) {
    const day = Number(fullNumeric[1]);
    const month = Number(fullNumeric[2]);
    const year = Number(fullNumeric[3]);
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(candidate.getTime()) && candidate.getTime() >= Date.now() - 86400000) {
      return candidate.toISOString().slice(0, 10);
    }
  }

  // 2) "15 de enero" / "15 de janeiro"
  const esPtNamed = text.match(
    /\b(3[01]|[12]\d|0?[1-9])\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|janeiro|fevereiro|mar[çc]o|maio|junho|julho|setembro|outubro|novembro|dezembro)(?:\s+de\s+(202\d))?/i
  );
  if (esPtNamed) {
    const day = Number(esPtNamed[1]);
    const month = MONTHS_MAP[esPtNamed[2].toLowerCase()];
    let year = esPtNamed[3] ? Number(esPtNamed[3]) : currentYear;
    if (month) {
      let candidate = new Date(Date.UTC(year, month - 1, day));
      if (!esPtNamed[3] && candidate.getTime() < Date.now() - 7 * 86400000) {
        year += 1;
        candidate = new Date(Date.UTC(year, month - 1, day));
      }
      return candidate.toISOString().slice(0, 10);
    }
  }

  // 3) English "Jan 15" / "January 15, 2027"
  const enNamed = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(3[01]|[12]\d|0?[1-9])(?:,?\s*(202\d))?/i
  );
  if (enNamed) {
    const month = MONTHS_MAP[enNamed[1].toLowerCase()];
    const day = Number(enNamed[2]);
    let year = enNamed[3] ? Number(enNamed[3]) : currentYear;
    if (month) {
      let candidate = new Date(Date.UTC(year, month - 1, day));
      if (!enNamed[3] && candidate.getTime() < Date.now() - 7 * 86400000) {
        year += 1;
        candidate = new Date(Date.UTC(year, month - 1, day));
      }
      return candidate.toISOString().slice(0, 10);
    }
  }

  // 4) Short numeric DD/MM (contextualized by fecha/hasta/prueba/trial)
  const shortNumeric = text.match(
    /(?:hasta(?:\s+el)?|fecha|cierre|d[ií]a|del)\s+(3[01]|[12]\d|0?[1-9])[\/\-](1[0-2]|0?[1-9])\b/i
  );
  if (shortNumeric) {
    const day = Number(shortNumeric[1]);
    const month = Number(shortNumeric[2]);
    let year = currentYear;
    let candidate = new Date(Date.UTC(year, month - 1, day));
    if (candidate.getTime() < Date.now() - 7 * 86400000) {
      year += 1;
      candidate = new Date(Date.UTC(year, month - 1, day));
    }
    return candidate.toISOString().slice(0, 10);
  }

  return defaultFutureDeadline(14);
}

function detectAges(text: string): { minAge: number; maxAge: number; categoriesHint: string } {
  const currentYear = new Date().getFullYear();
  const years = Array.from(text.matchAll(/\b(199\d|200\d|201[0-5])\b/g))
    .map((m) => parseInt(m[1], 10))
    .filter((y) => y >= currentYear - 40 && y <= currentYear - 11);

  if (years.length > 0) {
    const oldestYear = Math.min(...years);
    const youngestYear = Math.max(...years);
    const minAge = Math.max(12, Math.min(45, currentYear - youngestYear));
    const maxAge = Math.max(minAge, Math.min(50, currentYear - oldestYear));
    const categoriesHint =
      oldestYear === youngestYear ? `Cat. ${oldestYear}` : `Cat. ${oldestYear} a ${youngestYear}`;
    return { minAge, maxAge, categoriesHint };
  }

  const subMatches = Array.from(text.matchAll(/\b(?:sub|u)[\s-]?(\d{2})\b/gi)).map((m) =>
    parseInt(m[1], 10)
  );
  if (subMatches.length > 0) {
    const minSub = Math.min(...subMatches);
    const maxSub = Math.max(...subMatches);
    return {
      minAge: Math.max(12, minSub - 2),
      maxAge: Math.min(35, maxSub),
      categoriesHint: minSub === maxSub ? `Sub-${maxSub}` : `Sub-${minSub} a Sub-${maxSub}`,
    };
  }

  return { minAge: 15, maxAge: 23, categoriesHint: '' };
}

function detectPositionAndType(text: string): {
  offerType: 'prueba' | 'oferta_club' | 'staff';
  positionSought: string;
} {
  const lower = text.toLowerCase();
  if (
    /\b(director t[eé]cnico|entrenador|preparador f[ií]sico|analista de video|utilero|kinesi[oó]logo|head coach|assistant coach|fitness coach|goalkeeper coach|video analyst|physiotherapist|scout|treinador|preparador f[ií]sico)\b/i.test(
      lower
    )
  ) {
    if (lower.includes('preparador') || lower.includes('fitness')) {
      return { offerType: 'staff', positionSought: 'Preparador Físico' };
    }
    if (lower.includes('arqueros') || lower.includes('goalkeeper') || lower.includes('goleiro')) {
      return { offerType: 'staff', positionSought: 'Entrenador de Arqueros' };
    }
    if (lower.includes('utilero') || lower.includes('kit manager')) {
      return { offerType: 'staff', positionSought: 'Utilero / Logística Deportiva' };
    }
    if (lower.includes('analista') || lower.includes('analyst')) {
      return { offerType: 'staff', positionSought: 'Analista de Video / Táctico' };
    }
    if (lower.includes('kinesi') || lower.includes('physio') || lower.includes('fisiot')) {
      return { offerType: 'staff', positionSought: 'Kinesiólogo / Fisioterapeuta' };
    }
    return { offerType: 'staff', positionSought: 'Director Técnico (DT)' };
  }

  const offerType: 'prueba' | 'oferta_club' =
    /\b(contrato|sueldo|refuerzo|fichaje|buscamos jugador|signing|paid contract|salary|sal[aá]rio)\b/i.test(
      lower
    ) &&
    !/\b(prueba abierta|visor[ií]a|captaci[oó]n|open trial|tryout|id camp|showcase|peneira|avalia[çc][aã]o)\b/i.test(
      lower
    )
      ? 'oferta_club'
      : 'prueba';

  if (/\b(arquero|portero|guardameta|goalkeeper|goleiro)\b/i.test(lower) && !/\b(todas las posiciones|all positions)\b/i.test(lower)) {
    return { offerType, positionSought: 'Arquero' };
  }
  if (/\b(delantero|nueve|striker|forward|centroavante|atacante)\b/i.test(lower)) {
    return { offerType, positionSought: 'Delantero Centro' };
  }
  if (/\b(defensor central|marcador central|zaguero|zagueiro|center[\s-]?back|centre[\s-]?back)\b/i.test(lower)) {
    return { offerType, positionSought: 'Marcador Central' };
  }
  if (/\b(lateral|full[\s-]?back|wing[\s-]?back)\b/i.test(lower)) {
    return { offerType, positionSought: 'Lateral Derecho' };
  }
  if (/\b(volante|mediocampista|midfielder|meio[\s-]?campo)\b/i.test(lower)) {
    return { offerType, positionSought: 'Volante Mixto' };
  }

  return { offerType, positionSought: 'Todas las posiciones (Prueba abierta)' };
}

function detectCompensation(text: string): 'sueldo' | 'hospedaje' | 'viaticos' | 'amateur' {
  const lower = text.toLowerCase();
  if (/\b(sueldo|salario|sal[aá]rio|contrato remunerado|salary|paid contract|stipend)\b/i.test(lower)) {
    return 'sueldo';
  }
  if (/\b(pensi[oó]n|hospedaje|alojamiento|casa club|beca|scholarship|housing|accommodation|board|alojamento|moradia)\b/i.test(lower)) {
    return 'hospedaje';
  }
  if (/\b(vi[aá]ticos|transporte cubierto|travel expenses)\b/i.test(lower)) {
    return 'viaticos';
  }
  return 'amateur';
}

function detectLocationAndDialPrefix(text: string, sourceUrl?: string) {
  for (const entry of KNOWN_CITIES) {
    if (entry.pattern.test(text)) {
      const matchedCountry = COUNTRY_SIGNALS.find((c) => c.country === entry.country);
      return {
        locationCity: entry.city,
        locationState: entry.state,
        locationCountry: entry.country,
        dialPrefix: matchedCountry?.dialPrefix || '+',
      };
    }
  }

  const combined = `${text} ${sourceUrl || ''}`;
  for (const sig of COUNTRY_SIGNALS) {
    if (sig.pattern.test(text) || (sig.tld && sourceUrl && sig.tld.test(sourceUrl))) {
      return {
        locationCity: sig.defaultCity,
        locationState: sig.defaultCity,
        locationCountry: sig.country,
        dialPrefix: sig.dialPrefix,
      };
    }
  }

  if (/\b\+52\b/.test(combined)) {
    return { locationCity: 'Ciudad de México', locationState: 'Ciudad de México', locationCountry: 'México', dialPrefix: '+52' };
  }
  if (/\b\+34\b/.test(combined)) {
    return { locationCity: 'Madrid', locationState: 'Madrid', locationCountry: 'España', dialPrefix: '+34' };
  }
  if (/\b\+55\b/.test(combined)) {
    return { locationCity: 'São Paulo', locationState: 'São Paulo', locationCountry: 'Brasil', dialPrefix: '+55' };
  }
  if (/\b\+44\b/.test(combined)) {
    return { locationCity: 'Londres', locationState: 'Inglaterra', locationCountry: 'Reino Unido', dialPrefix: '+44' };
  }

  return {
    locationCity: 'A confirmar',
    locationState: '',
    locationCountry: 'Internacional',
    dialPrefix: '+',
  };
}

function detectContact(text: string, dialPrefix: string, sourceUrl?: string) {
  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const waMatch = text.match(/(?:\+\d{1,3}(?:[\s-]?\d{1,4}){2,4})|(?:\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{4})/);
  let phone = '';
  if (waMatch) {
    const digits = waMatch[0].replace(/[^\d]/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      if (waMatch[0].trim().startsWith('+')) {
        phone = `+${digits}`;
      } else if (dialPrefix && dialPrefix !== '+') {
        phone = `${dialPrefix}${digits.replace(/^0+/, '')}`;
      }
    }
  }
  const urlMatch = text.match(/https?:\/\/[^\s)]+/i);
  return {
    contactEmail: emailMatch ? emailMatch[0] : '',
    contactPhone: phone,
    applicationUrl: urlMatch ? urlMatch[0] : sourceUrl || '',
  };
}

function detectClubName(text: string): string {
  const clubMatch = text.match(
    /(?:club\s+atl[eé]tico|c\.?\s*a\.?|club|deportivo|social\s+y\s+deportivo|academia|academy|fc|f\.c\.|ceffo)\s+[A-ZÁÉÍÓÚÑ][a-zA-ZÁÉÍÓÚáéíóúñÑ0-9\s]{2,35}/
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
  const { minAge, maxAge, categoriesHint } = detectAges(cleanCaption);
  const { offerType, positionSought } = detectPositionAndType(cleanCaption);
  const compensationType = detectCompensation(cleanCaption);
  const loc = detectLocationAndDialPrefix(cleanCaption, sourceUrl);
  const contact = detectContact(cleanCaption, loc.dialPrefix, sourceUrl);
  const clubName = detectClubName(cleanCaption);
  const deadline = detectDeadlineFromText(cleanCaption);

  const addrMatch = cleanCaption.match(
    /(?:predio|direcci[oó]n|sede|av\.|avenida|calle|stadium|ground|complex|centro esportivo)\s*:?\s*([^\n]{5,90})/i
  );
  const locationAddress = addrMatch ? addrMatch[1].trim() : '';

  const staffDepartment =
    offerType === 'staff'
      ? /kinesi|m[eé]dic|nutri|psic[oó]log|physio|fisiot/i.test(cleanCaption)
        ? 'Departamento Médico y Rendimiento (Cuerpo Médico)'
        : /utiler|delegado|chofer|canchero|greenkeeper|kit/i.test(cleanCaption)
        ? 'Logística y Soporte Operativo'
        : /scout|ojeador|visor|data/i.test(cleanCaption)
        ? 'Captación y Gestión de Talentos (Scouting)'
        : 'Cuerpo Técnico y Dirección Deportiva'
      : '';

  const applicationType: ExtractedTrialData['applicationType'] =
    /forms\.gle|docs\.google\.com\/forms|typeform|jotform|formulario|register|registration/i.test(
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

  const titleSuffix = [categoriesHint, loc.locationCity !== 'A confirmar' ? loc.locationCity : '']
    .filter(Boolean)
    .join(' · ');

  const rawTitle = `${titlePrefix} – ${clubName}${titleSuffix ? ` (${titleSuffix})` : ''}`.slice(
    0,
    115
  );

  const description =
    cleanCaption.length >= 40
      ? cleanCaption
      : `Convocatoria deportiva publicada por ${clubName} para ${positionSought} (edades ${minAge} a ${maxAge} años${categoriesHint ? `, ${categoriesHint}` : ''}) en ${loc.locationCity}, ${loc.locationCountry}.`;

  const targetGender: ExtractedTrialData['targetGender'] =
    offerType === 'staff'
      ? 'mixto'
      : /\b(f[uú]tbol\s+femenino|jugadoras|femenin[oa]s?|damas|sub-\d+\s+fem|women['’]?s|female|futebol\s+feminino|femenil)\b/i.test(
          cleanCaption
        )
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
    deadline,
    description,
    contactPhone: contact.contactPhone,
    contactEmail: contact.contactEmail,
    applicationUrl: contact.applicationUrl,
    extractionMode: 'deterministic',
  };
}

async function enrichWithFreeWebSearchAgent(
  data: ExtractedTrialData,
  caption: string
): Promise<ExtractedTrialData> {
  const needsCity =
    !data.locationCity ||
    !data.locationCity.trim() ||
    data.locationCity.toLowerCase() === 'a confirmar';
  const needsState = !data.locationState || !data.locationState.trim();
  const needsAddress = !data.locationAddress || !data.locationAddress.trim();

  if (!needsCity && !needsState && !needsAddress) {
    return data;
  }

  // Extraer nombre probable del club o localidad desde clubName, title o caption
  const rawCandidate = (data.clubName || data.title || '')
    .replace(/^(prueba abierta|convocatoria|visor[ií]a|oferta)\s+(en|de|para)?\s*/i, '')
    .split(/[–—\-|·]/)[0]
    .trim();

  const handleMatch = caption.match(/@([a-zA-Z0-9_.]{3,35})/);
  const clubFromCaption =
    caption.match(/(?:club\s+(?:atl[eé]tico|social|deportivo)?\s*[A-ZÁÉÍÓÚÑ][a-zA-Záéíóúñ\s]{2,30})/i)?.[0] ||
    '';
  const queryBase = (
    (rawCandidate && rawCandidate.toLowerCase() !== 'club deportivo' ? rawCandidate : '') ||
    clubFromCaption ||
    (handleMatch ? handleMatch[1].replace(/[_.]/g, ' ') : '')
  ).trim();

  if (!queryBase || queryBase.length < 3) return data;

  let nextCity = needsCity ? '' : data.locationCity;
  let nextState = needsState ? '' : data.locationState;
  let nextCountry =
    data.locationCountry && data.locationCountry !== 'Internacional'
      ? data.locationCountry
      : '';
  let nextAddress = needsAddress ? '' : data.locationAddress;
  let extraSnippet = '';

  // 1. Buscar ubicación real en OpenStreetMap Nominatim (gratis, sin API key)
  try {
    const countryHint = nextCountry || 'Argentina';
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        `${queryBase} ${countryHint}`
      )}&format=json&addressdetails=1&limit=1`,
      {
        headers: { 'User-Agent': 'JugadorLibreBot/1.0 (https://jugadorlibre.com)' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (nomRes.ok) {
      const nomArr: any = await nomRes.json();
      const first = Array.isArray(nomArr) ? nomArr[0] : null;
      if (first?.address) {
        const addr = first.address;
        const foundCity =
          addr.city || addr.town || addr.village || addr.municipality || addr.suburb || '';
        const foundState = addr.state || addr.region || '';
        const foundCountry = addr.country || '';
        if (!nextCity && foundCity) nextCity = foundCity;
        if (!nextState && foundState) nextState = foundState;
        if (!nextCountry && foundCountry) nextCountry = foundCountry;
        if (!nextAddress && first.display_name) {
          nextAddress = first.display_name.split(',').slice(0, 3).join(',').trim();
        }
      }
    }
  } catch {
    // silencioso
  }

  // 2. Enriquecer con resumen de Wikipedia ES si falta contexto
  if ((data.description || '').trim().length < 220) {
    try {
      const wikiRes = await fetch(
        `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          `${queryBase} club fútbol`
        )}&utf8=1&format=json&srlimit=1`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (wikiRes.ok) {
        const wikiJson: any = await wikiRes.json();
        const snippet = wikiJson?.query?.search?.[0]?.snippet;
        if (typeof snippet === 'string' && snippet.trim()) {
          extraSnippet = snippet.replace(/<[^>]+>/g, '').trim();
        }
      }
    } catch {
      // silencioso
    }
  }

  const mergedDesc =
    extraSnippet && !(data.description || '').includes(extraSnippet.slice(0, 20))
      ? `${(data.description || '').trim()}\n\nℹ️ Referencia institucional:\n${extraSnippet}`.trim()
      : data.description;

  return {
    ...data,
    locationCity: nextCity || data.locationCity,
    locationState: nextState || data.locationState,
    locationCountry: nextCountry || data.locationCountry,
    locationAddress: nextAddress || data.locationAddress,
    description: mergedDesc,
  };
}

async function enrichMissingTrialDetailsWithAgent(
  data: ExtractedTrialData,
  caption: string
): Promise<ExtractedTrialData> {
  const needsAddress = !data.locationAddress || !data.locationAddress.trim();
  const needsCity =
    !data.locationCity ||
    !data.locationCity.trim() ||
    data.locationCity.toLowerCase() === 'a confirmar';
  const needsState = !data.locationState || !data.locationState.trim();
  const needsMoreContext = !data.description || data.description.trim().length < 180;

  if (!needsAddress && !needsCity && !needsState && !needsMoreContext) {
    return data;
  }

  const clubQuery = (data.clubName || data.title || '').trim();
  if (ENV.GEMINI_API_KEY && clubQuery) {
    try {
      const prompt = `Eres un agente investigador de fútbol encargado de completar datos faltantes de una convocatoria real.
Datos actuales extraídos del flyer/caption:
- Título: ${data.title}
- Club/Academia: ${clubQuery}
- Ciudad actual: ${data.locationCity || '(vacío)'}
- Provincia/Estado actual: ${data.locationState || '(vacío)'}
- País actual: ${data.locationCountry || '(vacío)'}
- Dirección/Predio actual: ${data.locationAddress || '(vacío)'}
- Texto original: ${caption.slice(0, 600)}

Usa búsqueda web para verificar la ubicación oficial del club o predio de entrenamiento (ciudad, provincia/estado, país, dirección del predio) y cualquier dato útil verificado de pruebas/captación de ese club.
Devuelve EXCLUSIVAMENTE un JSON válido (sin texto adicional) con estas claves:
{
  "locationCity": "ciudad verificada o vacío si no se confirma",
  "locationState": "provincia o estado verificado o vacío",
  "locationCountry": "país en español o vacío",
  "locationAddress": "nombre del predio y dirección verificada o vacío",
  "extraDetails": "1 o 2 oraciones breves verificadas (ej: predio oficial, requisitos habituales o canal de contacto oficial) sin inventar fechas ni teléfonos"
}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${ENV.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            tools: [{ googleSearch: {} }],
            generationConfig: { temperature: 0.1 },
          }),
        }
      );

      if (res.ok) {
        const json: any = await res.json();
        const text = json?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('\n')
          .trim();
        if (text) {
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const enriched = JSON.parse(jsonMatch[0]);
            const mergedDescription =
              enriched.extraDetails &&
              typeof enriched.extraDetails === 'string' &&
              enriched.extraDetails.trim() &&
              !(data.description || '').includes(enriched.extraDetails.trim().slice(0, 25))
                ? `${(data.description || '').trim()}\n\n📍 Datos verificados del club / predio:\n${enriched.extraDetails.trim()}`.trim()
                : data.description;

            return await enrichWithFreeWebSearchAgent(
              {
                ...data,
                locationCity:
                  (!needsCity ? data.locationCity : '') ||
                  enriched.locationCity?.trim() ||
                  data.locationCity,
                locationState:
                  data.locationState?.trim() || enriched.locationState?.trim() || data.locationState,
                locationCountry:
                  (data.locationCountry !== 'Internacional' ? data.locationCountry : '') ||
                  enriched.locationCountry?.trim() ||
                  data.locationCountry,
                locationAddress:
                  data.locationAddress?.trim() ||
                  enriched.locationAddress?.trim() ||
                  data.locationAddress,
                description: mergedDescription,
              },
              caption
            );
          }
        }
      }
    } catch (err) {
      logger.warn('[TrialExtractor] Agente Gemini omitido, usando búsqueda web gratuita', {
        error: String(err),
      });
    }
  }

  return await enrichWithFreeWebSearchAgent(data, caption);
}

async function extractOcrTextFromImageBase64(imageBase64: string): Promise<string> {
  if (!imageBase64) return '';
  let worker: any = null;
  try {
    const buffer = Buffer.from(imageBase64, 'base64');
    worker = await createWorker('spa');
    const result = await Promise.race([
      worker.recognize(buffer),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 25000)),
    ]);
    const text = result?.data?.text;
    return typeof text === 'string' ? text.trim() : '';
  } catch (err) {
    logger.warn('[TrialExtractor] OCR Tesseract omitido', { error: String(err) });
    return '';
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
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
      const prompt = `Eres un experto internacional en scouting y convocatorias de fútbol (LATAM, España/Europa, EE.UU. y Brasil). Analiza la imagen del flyer (si existe) y el texto/caption adjunto (puede estar en español, inglés o portugués).
Extrae TODOS los datos reales y devuelve EXCLUSIVAMENTE un objeto JSON válido con estas claves exactas:
{
  "title": "Título claro en español <= 110 chars incluyendo club, categorías/años y ciudad (ej: Prueba abierta Club X – Cat. 2007 a 2010 – Madrid)",
  "clubName": "Nombre del club o academia",
  "offerType": "prueba" | "oferta_club" | "staff",
  "staffDepartment": "Solo si offerType es staff: 'Cuerpo Técnico y Dirección Deportiva' | 'Departamento Médico y Rendimiento (Cuerpo Médico)' | 'Logística y Soporte Operativo' | 'Captación y Gestión de Talentos (Scouting)', sino vacío",
  "targetGender": "Si offerType es 'staff' usa 'mixto'. Si menciona fútbol femenino, jugadoras, women's, femenil o futebol feminino usa 'femenino'. Sino 'masculino'",
  "positionSought": "Si es prueba abierta usa 'Todas las posiciones (Prueba abierta)'. Si busca puesto específico usa uno de: 'Arquero', 'Marcador Central', 'Lateral Derecho', 'Lateral Izquierdo', 'Volante Central / Defensivo', 'Volante Mixto', 'Enganche / Mediapunta', 'Extremo Derecho', 'Extremo Izquierdo', 'Delantero Centro', 'Segundo Delantero'. Si es staff usa el cargo exacto.",
  "minAge": número entero (12..50; si dice categorías por año ej. 2007 a 2011, calcula edad usando año actual ${currentYear}),
  "maxAge": número entero (>= minAge),
  "preferredFoot": "Derecha" | "Izquierda" | "Ambidiestro" | "Cualquiera",
  "compensationType": "sueldo" | "hospedaje" (incluye pensión, beca, housing) | "viaticos" | "amateur",
  "applicationType": "whatsapp" (si hay WhatsApp) | "email" (si pide enviar CV por correo) | "google_form" (si hay formulario o link de registro externo) | "in_person" (si es presencial en sede sin link) | "in_app",
  "locationCity": "Ciudad real (NO asumas Buenos Aires si es de otro país; ej: Madrid, Ciudad de México, Miami, São Paulo, Londres, Rosario)",
  "locationState": "Provincia, estado o región sin paréntesis extra",
  "locationCountry": "País en español (ej: Argentina, México, España, Chile, Perú, Colombia, Uruguay, Brasil, Estados Unidos, Reino Unido, Alemania, Italia)",
  "locationAddress": "Predio, estadio, complejo o dirección exacta que figure",
  "deadline": "YYYY-MM-DD (fecha límite real extraída del texto/flyer; si no figura, usa ${defaultFutureDeadline(14)})",
  "description": "Descripción ordenada y completa en español con 📅 Días y horarios, 📍 Sede/País y 📋 Requisitos (visa/pasaporte UE/apto médico si aplica)",
  "contactPhone": "WhatsApp internacional con código de país si figura (ej +34..., +52..., +549...), sino vacío",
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
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${ENV.GEMINI_API_KEY}`,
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
          const combined: ExtractedTrialData = {
            ...fallback,
            ...parsed,
            minAge: Math.max(12, Math.min(50, Number(parsed.minAge) || fallback.minAge)),
            maxAge: Math.max(
              Math.max(12, Math.min(50, Number(parsed.minAge) || fallback.minAge)),
              Math.min(55, Number(parsed.maxAge) || fallback.maxAge)
            ),
            extractionMode: 'gemini-vision',
          };
          return await enrichMissingTrialDetailsWithAgent(combined, caption);
        }
      }
    } catch (err) {
      logger.warn('[TrialExtractor] Fallback a parser determinista tras error en Gemini Vision', {
        error: String(err),
      });
    }
  }

  let effectiveCaption = caption;
  let ocrText = '';
  if (hasImage && input.imageBase64) {
    ocrText = await extractOcrTextFromImageBase64(input.imageBase64);
    if (ocrText) {
      effectiveCaption = [caption, ocrText].filter(Boolean).join('\n\n').trim();
    }
  }

  const deterministic = extractTrialDeterministically(effectiveCaption, input.sourceUrl);
  const enriched = await enrichMissingTrialDetailsWithAgent(deterministic, effectiveCaption);
  return ocrText ? { ...enriched, ocrText } : enriched;
}
