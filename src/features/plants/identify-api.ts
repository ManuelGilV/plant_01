import { File } from 'expo-file-system';
import type { LightBand, ToxicityLevel } from '@/domain/types';

export interface PlantIdentificationCandidate {
  scientificName: string;
  commonName: string | null;
  score: number;
}

export interface PlantCareSuggestion {
  preferredBand: LightBand | null;
  wateringGuidance: string | null;
  peopleToxicity: ToxicityLevel;
  catsToxicity: ToxicityLevel;
  dogsToxicity: ToxicityLevel;
  notes: string[];
  reference: string;
}

interface IdentificationResponse {
  candidates?: unknown;
  error?: unknown;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 45_000;

/** Sends one user-selected photo to the configured proxy. No botanical API key is stored in this app. */
export async function identifyPlantPhoto(imageUri: string): Promise<PlantIdentificationCandidate[]> {
  const endpoint = process.env.EXPO_PUBLIC_PLANT_IDENTIFY_URL?.trim();
  if (!endpoint) {
    throw new Error('La identificación online aún no está configurada. Hace falta desplegar el proxy y añadir su URL en .env.local.');
  }

  const image = new File(imageUri);
  if (!image.exists) throw new Error('No se encuentra la foto. Vuelve a tomarla.');
  if (image.size > MAX_IMAGE_BYTES) throw new Error('La foto pesa más de 8 MB. Toma otra con menos zoom o recorta el encuadre.');

  const imageBase64 = await image.base64();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg' }),
      signal: controller.signal,
    });
    const body = await response.json() as IdentificationResponse;
    if (!response.ok) {
      const error = typeof body.error === 'string' ? body.error : 'El servicio de identificación no respondió correctamente.';
      throw new Error(error);
    }
    if (!Array.isArray(body.candidates)) return [];

    return body.candidates.flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object') return [];
      const item = candidate as Record<string, unknown>;
      if (typeof item.scientificName !== 'string' || typeof item.score !== 'number') return [];
      return [{
        scientificName: item.scientificName,
        commonName: typeof item.commonName === 'string' ? item.commonName : null,
        score: Math.max(0, Math.min(1, item.score)),
      }];
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('La identificación tardó demasiado. Comprueba la conexión e inténtalo otra vez.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchPlantCare(scientificName: string): Promise<PlantCareSuggestion | null> {
  const identifyEndpoint = process.env.EXPO_PUBLIC_PLANT_IDENTIFY_URL?.trim();
  if (!identifyEndpoint) return null;

  const careEndpoint = identifyEndpoint.replace(/\/identify\/?$/, '/care');
  if (careEndpoint === identifyEndpoint) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = new URL(careEndpoint);
    url.searchParams.set('scientificName', scientificName);
    const response = await fetch(url.toString(), { signal: controller.signal });
    if (!response.ok) return null;
    const body = await response.json() as { care?: unknown; reason?: unknown };
    if (!body.care || typeof body.care !== 'object') {
      if (body.reason === 'care-provider-not-configured') {
        throw new Error('Para traer cuidados automáticamente, guarda PERENUAL_API_KEY como secreto del Worker.');
      }
      return null;
    }

    const data = body.care as Record<string, unknown>;
    const sunlight = Array.isArray(data.sunlight)
      ? data.sunlight.filter((item): item is string => typeof item === 'string')
      : [];
    const watering = typeof data.watering === 'string' ? data.watering : null;
    const benchmark = typeof data.wateringBenchmark === 'string' ? data.wateringBenchmark : null;
    const preferredBand = mapSunlight(sunlight);
    const wateringGuidance = formatWatering(watering, benchmark);
    const humanToxicity = toxicityFromBoolean(data.poisonousToHumans);
    const petToxicity = toxicityFromBoolean(data.poisonousToPets);
    const notes = [
      sunlight.length ? 'Luz publicada por Perenual: ' + sunlight.join(', ') + '.' : null,
      wateringGuidance ? 'Riego publicado por Perenual: ' + wateringGuidance : null,
      typeof data.indoor === 'boolean' ? (data.indoor ? 'La base de datos la marca como apta para interior.' : 'La base de datos no la marca como especie de interior.') : null,
    ].filter((note): note is string => note !== null);

    return {
      preferredBand,
      wateringGuidance,
      peopleToxicity: humanToxicity,
      catsToxicity: petToxicity,
      dogsToxicity: petToxicity,
      notes,
      reference: 'https://www.perenual.com/docs/api',
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Para traer cuidados automáticamente')) throw error;
    // Network failures are optional here; they must not block adding a plant manually.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function mapSunlight(values: string[]): LightBand | null {
  const normalized = values.map((value) => value.toLowerCase().replace(/[_-]/g, ' '));
  if (normalized.length === 0) return null;
  if (normalized.every((value) => value.includes('full shade'))) return 'low';
  if (normalized.length === 1 && normalized[0]?.includes('full sun')) return 'direct_sun';
  return 'bright_indirect';
}

function formatWatering(watering: string | null, benchmark: string | null) {
  if (!watering && !benchmark) return null;
  const translated: Record<string, string> = {
    frequent: 'frecuente',
    average: 'moderado',
    minimum: 'escaso',
    none: 'muy poco o ninguno',
  };
  const level = watering ? translated[watering.toLowerCase()] ?? watering : null;
  return [level, benchmark ? `referencia ${benchmark}` : null]
    .filter((item): item is string => item !== null)
    .join(' · ') + '.';
}

function toxicityFromBoolean(value: unknown): ToxicityLevel {
  if (value === true) return 'reported_toxic';
  if (value === false) return 'reported_non_toxic';
  return 'unknown';
}
