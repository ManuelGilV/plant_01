import { requireNativeModule } from 'expo-modules-core';

export interface VisualLabel {
  label: string;
  confidence: number;
}

export interface LocalImageAnalysis {
  textLines: string[];
  labels: VisualLabel[];
  processedOnDevice: true;
}

interface PlantVisionNativeModule {
  analyzeImage(imageUri: string): Promise<LocalImageAnalysis>;
}

export function analyzeImageOnDevice(imageUri: string) {
  const module = requireNativeModule<PlantVisionNativeModule>('PlantVision');
  return module.analyzeImage(imageUri);
}
