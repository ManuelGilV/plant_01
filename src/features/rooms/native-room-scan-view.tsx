import type { ComponentType } from 'react';
import { requireNativeViewManager } from 'expo-modules-core';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export interface RoomScanCapture {
  imageUri?: string;
  xM?: number;
  zM?: number;
  errorMessage?: string;
}

export interface RoomScanTracking {
  state: 'initializing' | 'normal' | 'limited' | 'unavailable' | 'error';
  message: string;
}

export interface NativeRoomScanViewProps extends ViewProps {
  active: boolean;
  captureTrigger: number;
  onCapture: (event: NativeSyntheticEvent<RoomScanCapture>) => void;
  onTracking: (event: NativeSyntheticEvent<RoomScanTracking>) => void;
}

export type NativeRoomScanViewComponent = ComponentType<NativeRoomScanViewProps>;

let nativeView: NativeRoomScanViewComponent | null = null;
try {
  nativeView = requireNativeViewManager<NativeRoomScanViewProps>('PlantRoomScanView');
} catch {
  nativeView = null;
}

export const nativeRoomScanViewAvailable = nativeView !== null;

export function NativeRoomScanView(props: NativeRoomScanViewProps) {
  const NativeView = nativeView;
  return NativeView ? <NativeView {...props} /> : null;
}
