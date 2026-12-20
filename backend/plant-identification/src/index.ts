interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  PLANTNET_API_KEY: string;
  PERENUAL_API_KEY?: string;
  IDENTIFY_LIMITER: RateLimitBinding;
}

interface PlantNetResult {
  score?: unknown;
  species?: {
    scientificNameWithoutAuthor?: unknown;
    scientificName?: unknown;
    commonNames?: unknown;
  };
}

interface PerenualSpeciesSummary {
  id?: unknown;
  scientific_name?: unknown;
}

interface PerenualDetail {
  sunlight?: unknown;
  watering?: unknown;
  watering_general_benchmark?: { value?: unknown; unit?: unknown };
  poisonous_to_humans?: unknown;
  poisonous_to_pets?: unknown;
  indoor?: unknown;
}

const MAX_REQUEST_CHARS = 11_500_000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return json({ ok: true }, 200);
    const url = new URL(request.url);
    const isCareRequest = url.pathname === '/care' && request.method === 'GET';
    const isIdentifyRequest = url.pathname === '/identify' && request.method === 'POST';
    if (!isCareRequest && !isIdentifyRequest) {
      return json({ error: 'Ruta no disponible.' }, 404);
    }

    const connectingIp = request.headers.get('cf-connecting-ip') ?? 'unknown-client';
    const rateLimit = await env.IDENTIFY_LIMITER.limit({ key: connectingIp });
    if (!rateLimit.success) return json({ error: 'Límite temporal alcanzado. Espera un minuto e inténtalo otra vez.' }, 429);
    if (isCareRequest) return fetchCareSuggestion(url.searchParams.get('scientificName'), env);

    const contentLength = Number(request.headers.get('content-length') ?? 0);
    if (contentLength > MAX_REQUEST_CHARS) return json({ error: 'La imagen supera el tamaño permitido.' }, 413);

    let payload: { imageBase64?: unknown; mimeType?: unknown };
    try {
      const text = await request.text();
      if (text.length > MAX_REQUEST_CHARS) return json({ error: 'La imagen supera el tamaño permitido.' }, 413);
      payload = JSON.parse(text) as { imageBase64?: unknown; mimeType?: unknown };
    } catch {
      return json({ error: 'La solicitud no contiene una imagen válida.' }, 400);
    }

    if (typeof payload.imageBase64 !== 'string' || payload.mimeType !== 'image/jpeg') {
      return json({ error: 'Se esperaba una fotografía JPEG.' }, 400);
    }
    const encoded = payload.imageBase64.replace(/\s/g, '');
    if (!encoded || encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      return json({ error: 'La fotografía no tiene un formato válido o supera 8 MB.' }, 400);
    }

    let bytes: Uint8Array;
    try {
      const binary = atob(encoded);
      bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch {
      return json({ error: 'No se pudo leer la fotografía.' }, 400);
    }
    if (bytes.byteLength > MAX_IMAGE_BYTES) return json({ error: 'La fotografía supera 8 MB.' }, 413);

    const form = new FormData();
    form.append('organs', 'auto');
    const imageBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(imageBuffer).set(bytes);
    form.append('images', new Blob([imageBuffer], { type: 'image/jpeg' }), 'plant.jpg');
    const plantNetUrl = new URL('https://my-api.plantnet.org/v2/identify/all');
    plantNetUrl.searchParams.set('api-key', env.PLANTNET_API_KEY);
    plantNetUrl.searchParams.set('lang', 'es');
    plantNetUrl.searchParams.set('nb-results', '5');

    let upstream: Response;
    try {
      upstream = await fetch(plantNetUrl, { method: 'POST', body: form });
    } catch {
      return json({ error: 'El servicio botánico no está disponible ahora.' }, 502);
    }
    if (upstream.status === 404) return json({ candidates: [] });
    if (upstream.status === 429) return json({ error: 'Se alcanzó la cuota diaria de identificación de Pl@ntNet.' }, 429);
    if (!upstream.ok) return json({ error: 'Pl@ntNet no pudo procesar la foto.' }, 502);

    let response: { results?: PlantNetResult[] };
    try {
      response = await upstream.json() as { results?: PlantNetResult[] };
    } catch {
      return json({ error: 'La respuesta botánica no se pudo leer.' }, 502);
    }

    const candidates = (response.results ?? []).flatMap((result) => {
      const species = result.species;
      const scientificName = typeof species?.scientificNameWithoutAuthor === 'string'
        ? species.scientificNameWithoutAuthor
        : typeof species?.scientificName === 'string' ? species.scientificName : null;
      if (!scientificName || typeof result.score !== 'number') return [];
      const names = Array.isArray(species?.commonNames)
        ? species.commonNames.filter((name): name is string => typeof name === 'string')
        : [];
      return [{ scientificName, commonName: names[0] ?? null, score: result.score }];
    }).slice(0, 5);

    return json({ candidates });
  },
};

async function fetchCareSuggestion(scientificName: string | null, env: Env) {
  const query = scientificName?.trim() ?? '';
  if (!query || query.length > 120 || /[^\p{L}\p{M} .'-]/u.test(query)) return json({ care: null }, 400);
  if (!env.PERENUAL_API_KEY) return json({ care: null, reason: 'care-provider-not-configured' });

  const listUrl = new URL('https://www.perenual.com/api/v2/species-list');
  listUrl.searchParams.set('key', env.PERENUAL_API_KEY);
  listUrl.searchParams.set('q', query);
  listUrl.searchParams.set('page', '1');
  try {
    const listResponse = await fetch(listUrl);
    if (!listResponse.ok) return json({ care: null });
    const listPayload = await listResponse.json() as { data?: PerenualSpeciesSummary[] };
    const wanted = normalizeScientificName(query);
    const match = (listPayload.data ?? []).find((item) => {
      const names = Array.isArray(item.scientific_name)
        ? item.scientific_name.filter((name): name is string => typeof name === 'string')
        : [];
      return names.some((name) => normalizeScientificName(name) === wanted);
    });
    if (typeof match?.id !== 'number') return json({ care: null });

    const detailUrl = new URL(`https://www.perenual.com/api/v2/species/details/${match.id}`);
    detailUrl.searchParams.set('key', env.PERENUAL_API_KEY);
    const detailResponse = await fetch(detailUrl);
    if (!detailResponse.ok) return json({ care: null });
    const detail = await detailResponse.json() as PerenualDetail;
    return json({
      care: {
        sunlight: Array.isArray(detail.sunlight)
          ? detail.sunlight.filter((item): item is string => typeof item === 'string').slice(0, 5)
          : [],
        watering: typeof detail.watering === 'string' ? detail.watering : null,
        wateringBenchmark: formatBenchmark(detail.watering_general_benchmark),
        poisonousToHumans: typeof detail.poisonous_to_humans === 'boolean' ? detail.poisonous_to_humans : null,
        poisonousToPets: typeof detail.poisonous_to_pets === 'boolean' ? detail.poisonous_to_pets : null,
        indoor: typeof detail.indoor === 'boolean' ? detail.indoor : null,
      },
    });
  } catch {
    return json({ care: null });
  }
}

function formatBenchmark(value: PerenualDetail['watering_general_benchmark']): string | null {
  if (!value || (typeof value.value !== 'string' && typeof value.value !== 'number') || typeof value.unit !== 'string') return null;
  return `${String(value.value)} ${value.unit}`;
}

function normalizeScientificName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    },
  });
}
