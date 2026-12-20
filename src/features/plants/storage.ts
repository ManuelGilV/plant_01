import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PlantProfile } from '@/domain/types';

const STORAGE_KEY = 'plant-place:plants:v1';

export async function getSavedPlants(): Promise<PlantProfile[]> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY);
  if (!stored) return [];

  try {
    const value = JSON.parse(stored) as unknown;
    return Array.isArray(value) ? value as PlantProfile[] : [];
  } catch {
    return [];
  }
}

export async function savePlantProfile(profile: PlantProfile) {
  const current = await getSavedPlants();
  const next = [profile, ...current.filter((item) => item.id !== profile.id)];
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function removePlantProfile(plantId: string) {
  const next = (await getSavedPlants()).filter((item) => item.id !== plantId);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
