import { URL } from 'url';

export interface ValidatedVideoRecord {
  provider: 'youtube' | 'vimeo' | 'google_drive';
  cleanUrl: string;
  videoId: string;
}

export interface VideoAvailabilityResult {
  available: boolean;
  provider: 'youtube' | 'vimeo' | 'google_drive';
  cleanUrl: string;
  videoId: string;
  statusCode?: number;
  reason?: string;
}

const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
  'drive.google.com',
]);

export function validateAndCleanVideoUrl(rawUrl: string): ValidatedVideoRecord {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('La URL del video es obligatoria.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Formato de URL inválido.');
  }

  // 1. Validar protocolo HTTPS
  if (parsed.protocol !== 'https:') {
    throw new Error('El enlace debe utilizar el protocolo seguro HTTPS.');
  }

  // 2. Validar contra lista blanca
  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(hostname)) {
    throw new Error('Solo se admiten enlaces de YouTube, Vimeo o Google Drive.');
  }

  // 3. YouTube
  if (hostname.includes('youtube.com') || hostname === 'youtu.be') {
    let videoId: string | null = null;

    if (hostname === 'youtu.be') {
      videoId = parsed.pathname.slice(1);
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2];
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2];
    }

    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      throw new Error('ID de video de YouTube no reconocido.');
    }

    return {
      provider: 'youtube',
      cleanUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
    };
  }

  // 4. Vimeo
  if (hostname.includes('vimeo.com')) {
    const match = parsed.pathname.match(/\/(\d+)(?:$|\/)/);
    if (!match || !match[1]) {
      throw new Error('ID de video de Vimeo no reconocido.');
    }
    return {
      provider: 'vimeo',
      cleanUrl: `https://vimeo.com/${match[1]}`,
      videoId: match[1],
    };
  }

  // 5. Google Drive
  if (hostname === 'drive.google.com') {
    const match = parsed.pathname.match(/\/file\/d\/([\w-]+)/);
    if (!match || !match[1]) {
      throw new Error('El enlace de Google Drive debe ser de tipo /file/d/[ID]/view.');
    }
    return {
      provider: 'google_drive',
      cleanUrl: `https://drive.google.com/file/d/${match[1]}/view`,
      videoId: match[1],
    };
  }

  throw new Error('Proveedor de video no soportado.');
}

/**
 * DT-06: Verificación asíncrona ligera de disponibilidad de enlace externo (oEmbed / HEAD)
 * Mantiene costo operativo $0 sin descargar ni transcodificar flujos de video.
 */
export async function verifyVideoAvailability(
  rawUrlOrRecord: string | ValidatedVideoRecord,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<VideoAvailabilityResult> {
  const record =
    typeof rawUrlOrRecord === 'string'
      ? validateAndCleanVideoUrl(rawUrlOrRecord)
      : rawUrlOrRecord;

  const timeoutMs = options?.timeoutMs ?? 2500;
  const fetchFn = options?.fetchImpl || globalThis.fetch;

  let checkUrl: string;
  let method: 'GET' | 'HEAD' = 'GET';

  if (record.provider === 'youtube') {
    checkUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(record.cleanUrl)}&format=json`;
  } else if (record.provider === 'vimeo') {
    checkUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(record.cleanUrl)}`;
  } else {
    checkUrl = record.cleanUrl;
    method = 'HEAD';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(checkUrl, {
      method,
      signal: controller.signal,
      redirect: 'follow',
    });

    if (response.status === 404 || response.status === 401 || response.status === 403 || response.status === 410) {
      return {
        available: false,
        provider: record.provider,
        cleanUrl: record.cleanUrl,
        videoId: record.videoId,
        statusCode: response.status,
        reason: 'El video fue eliminado o es privado en la plataforma de origen.',
      };
    }

    return {
      available: response.ok || (response.status >= 200 && response.status < 400),
      provider: record.provider,
      cleanUrl: record.cleanUrl,
      videoId: record.videoId,
      statusCode: response.status,
    };
  } catch (err: any) {
    // Si hay timeout o entorno sin salida a internet, se permite con advertencia de red
    return {
      available: true,
      provider: record.provider,
      cleanUrl: record.cleanUrl,
      videoId: record.videoId,
      reason: err?.name === 'AbortError' ? 'Timeout verificando origen externo' : 'Verificación offline permitida',
    };
  } finally {
    clearTimeout(timer);
  }
}
