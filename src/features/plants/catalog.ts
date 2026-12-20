import type { LightBand, PlantProfile, ToxicityLevel } from '@/domain/types';

export interface PlantCareEntry {
  id: string;
  commonName: string;
  scientificName: string;
  aliases: string[];
  preferredBand: LightBand;
  lightGuidance: string;
  wateringGuidance: string;
  toxicityCats: ToxicityLevel;
  toxicityDogs: ToxicityLevel;
  toxicityNote: string;
  draftSensitivity: PlantProfile['sensitivity']['drafts'];
  heatSensitivity: PlantProfile['sensitivity']['nearbyHeat'];
  references: string[];
}

export const PLANT_CARE_CATALOG: PlantCareEntry[] = [
  {
    id: 'monstera-deliciosa',
    commonName: 'Costilla de Adán',
    scientificName: 'Monstera deliciosa',
    aliases: ['monstera', 'costilla de adán', 'ceriman', 'swiss cheese plant'],
    preferredBand: 'bright_indirect',
    lightGuidance: 'Luz abundante indirecta; evita el sol fuerte del mediodía sobre las hojas.',
    wateringGuidance: 'Deja que el sustrato casi se seque y riega a fondo; no dejes la maceta en agua.',
    toxicityCats: 'reported_toxic',
    toxicityDogs: 'reported_toxic',
    toxicityNote: 'ASPCA la registra como tóxica para perros y gatos por oxalatos cálcicos insolubles.',
    draftSensitivity: 'unknown',
    heatSensitivity: 'high',
    references: [
      'https://www.rhs.org.uk/plants/swiss-cheese-plants',
      'https://www.aspca.org/pet-care/aspca-poison-control/toxic-and-non-toxic-plants/swiss-cheese-plant',
    ],
  },
  {
    id: 'epipremnum-aureum',
    commonName: 'Poto',
    scientificName: 'Epipremnum aureum',
    aliases: ['pothos', 'poto', 'potus', 'devil’s ivy', 'devils ivy', 'golden pothos'],
    preferredBand: 'bright_indirect',
    lightGuidance: 'Prefiere luz brillante indirecta; tolera algo de sombra y crece más despacio.',
    wateringGuidance: 'Deja secar los primeros 2 cm de sustrato entre riegos; evita el encharcamiento.',
    toxicityCats: 'reported_toxic',
    toxicityDogs: 'reported_toxic',
    toxicityNote: 'ASPCA la registra como tóxica para perros y gatos por oxalatos cálcicos insolubles.',
    draftSensitivity: 'high',
    heatSensitivity: 'unknown',
    references: [
      'https://www.rhs.org.uk/plants/epipremnum',
      'https://www.aspca.org/pet-care/aspca-poison-control/toxic-and-non-toxic-plants/golden-pothos',
    ],
  },
  {
    id: 'chlorophytum-comosum',
    commonName: 'Cinta o planta araña',
    scientificName: 'Chlorophytum comosum',
    aliases: ['cinta', 'planta araña', 'spider plant', 'ribbon plant', 'chlorophytum'],
    preferredBand: 'bright_indirect',
    lightGuidance: 'Crece con luz indirecta brillante y tolera niveles de luz más bajos.',
    wateringGuidance: 'Riega con regularidad y deja escurrir; no mantengas el sustrato empapado.',
    toxicityCats: 'reported_non_toxic',
    toxicityDogs: 'reported_non_toxic',
    toxicityNote: 'ASPCA la clasifica como no tóxica para perros y gatos; ingerir plantas aun así puede causar malestar.',
    draftSensitivity: 'unknown',
    heatSensitivity: 'unknown',
    references: [
      'https://www.rhs.org.uk/plants/spider-plants/growing-guide',
      'https://www.aspca.org/pet-care/aspca-poison-control/toxic-and-non-toxic-plants/spider-plant',
    ],
  },
];

export function searchPlantCareCatalog(query: string) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return PLANT_CARE_CATALOG;

  return PLANT_CARE_CATALOG.filter((entry) =>
    [entry.commonName, entry.scientificName, ...entry.aliases]
      .some((value) => normalize(value).includes(normalizedQuery)),
  );
}

export function findCatalogPlant(query: string) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return null;

  return PLANT_CARE_CATALOG.find((entry) =>
    [entry.commonName, entry.scientificName, ...entry.aliases]
      .some((value) => normalize(value) === normalizedQuery),
  ) ?? null;
}

export function profileFromCatalog(entry: PlantCareEntry, plantId: string, photoUri: string | null): PlantProfile {
  return {
    id: plantId,
    identity: {
      commonName: entry.commonName,
      scientificName: entry.scientificName,
      source: 'manual',
      confidence0To1: 1,
      verifiedByUser: true,
    },
    photos: photoUri ? [{ id: plantId + '-photo', kind: 'plant', uri: photoUri }] : [],
    light: {
      preferredBand: entry.preferredBand,
      toleratesDirectSun: false,
      minimumDliMolPerM2Day: null,
      targetDliMolPerM2Day: null,
    },
    watering: {
      guidance: entry.wateringGuidance,
      intervalDays: null,
    },
    toxicity: {
      people: 'unknown',
      cats: entry.toxicityCats,
      dogs: entry.toxicityDogs,
    },
    sensitivity: {
      drafts: entry.draftSensitivity,
      nearbyHeat: entry.heatSensitivity,
    },
    careNotes: [entry.lightGuidance, entry.toxicityNote],
    careReferences: entry.references,
  };
}

export function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
