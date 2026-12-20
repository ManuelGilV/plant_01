import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExportType, ScanStatus, useRoomPlan } from 'expo-roomplan';

import type { Room } from '@/domain/types';
import { roomPlanJsonToRoom } from '@/features/rooms/room-plan-parser';

const STORAGE_PREFIX = 'plant-place:room:v1:';

export interface RoomPlanCaptureProps {
  roomId: string;
  roomName: string;
  onClose: () => void;
  onRoomSaved: (room: Room) => void;
}

export function RoomPlanCapture({ roomId, roomName, onClose, onRoomSaved }: RoomPlanCaptureProps) {
  const { startRoomPlan, roomScanStatus, jsonUrl, errorMessage } = useRoomPlan({
    exportType: ExportType.Parametric,
    sendFileLoc: true,
  });
  const [isOpeningCamera, setIsOpeningCamera] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [statusMessage, setStatusMessage] = useState('El escáner nativo está listo.');
  const handledError = useRef<string | null>(null);

  useEffect(() => {
    if (roomScanStatus !== ScanStatus.Error || !errorMessage || handledError.current === errorMessage) return;
    handledError.current = errorMessage;
    setStatusMessage('El escaneo no pudo completarse.');
    Alert.alert(
      'No se pudo escanear',
      errorMessage.includes('not supported')
        ? 'RoomPlan necesita un iPhone compatible con LiDAR. Prueba con tu iPhone 17 Pro Max o crea el plano manualmente.'
        : errorMessage,
    );
  }, [errorMessage, roomScanStatus]);

  useEffect(() => {
    if (!jsonUrl) return;
    const capturedJsonUrl = jsonUrl;
    let active = true;

    async function saveCapturedRoom() {
      setIsSavingPlan(true);
      setStatusMessage('Convirtiendo el escaneo en un plano editable…');
      try {
        const jsonText = await new File(capturedJsonUrl).text();
        const room = roomPlanJsonToRoom(JSON.parse(jsonText) as unknown, roomId, roomName);
        await AsyncStorage.setItem(`${STORAGE_PREFIX}${roomId}`, JSON.stringify(room));
        if (active) onRoomSaved(room);
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Vuelve a escanear la estancia.';
        setStatusMessage('No se pudo convertir el escaneo.');
        Alert.alert('No se pudo crear el plano', `${message} Puedes corregirlo con el editor manual.`);
      } finally {
        if (active) setIsSavingPlan(false);
      }
    }

    void saveCapturedRoom();
    return () => {
      active = false;
    };
  }, [jsonUrl, onRoomSaved, roomId, roomName]);

  async function beginScan() {
    setIsOpeningCamera(true);
    setStatusMessage('Abriendo RoomPlan…');
    try {
      await startRoomPlan(roomId);
      setStatusMessage('Sigue las indicaciones del iPhone y finaliza el escaneo para guardar el plano.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo iniciar la cámara.';
      setStatusMessage('RoomPlan no se pudo abrir.');
      Alert.alert('No se pudo abrir el escáner', message);
    } finally {
      setIsOpeningCamera(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeGlyph}>‹</Text>
            </Pressable>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>CREAR PLANO CON CÁMARA</Text>
              <Text style={styles.title}>{roomName}</Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Escaneo de estancia con LiDAR</Text>
            <Text style={styles.infoBody}>
              Recorre despacio la habitación con el iPhone 17 Pro Max. RoomPlan propone paredes, ventanas y algunos muebles con sus medidas. Revisa el plano después: radiadores, aire acondicionado, cortinas y corrientes se deben comprobar o añadir manualmente.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={isOpeningCamera || isSavingPlan}
            onPress={beginScan}
            style={({ pressed }) => [
              styles.scanButton,
              (isOpeningCamera || isSavingPlan) && styles.buttonDisabled,
              pressed && styles.buttonPressed,
            ]}>
            <Text style={styles.scanButtonTitle}>
              {isOpeningCamera ? 'Abriendo cámara…' : isSavingPlan ? 'Creando plano…' : 'Abrir cámara y escanear'}
            </Text>
            <Text style={styles.scanButtonSubtitle}>El iPhone mostrará las indicaciones del escáner</Text>
          </Pressable>

          <View style={styles.statusCard}>
            <View style={[styles.statusDot, roomScanStatus === ScanStatus.Error && styles.statusDotError]} />
            <Text style={styles.statusText}>{statusMessage}</Text>
          </View>

          <Text style={styles.footerText}>
            Requiere la app de desarrollo de Plant Place y un iPhone con LiDAR. En Expo Go puedes seguir usando el plano manual.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F4ED' },
  scrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 28 },
  content: { width: '100%', maxWidth: 520, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  closeButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  closeGlyph: { color: '#124638', fontSize: 34, lineHeight: 38, marginTop: -4 },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: '#74817B', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#124638', fontSize: 26, fontWeight: '700' },
  infoCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 8 },
  infoTitle: { color: '#173B32', fontSize: 17, fontWeight: '700' },
  infoBody: { color: '#74817B', fontSize: 14, lineHeight: 21 },
  scanButton: { minHeight: 64, borderRadius: 16, backgroundColor: '#124638', padding: 12, alignItems: 'center', justifyContent: 'center', gap: 3 },
  scanButtonTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  scanButtonSubtitle: { color: '#D5E4DB', fontSize: 11 },
  buttonDisabled: { opacity: 0.55 },
  buttonPressed: { opacity: 0.82 },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14 },
  statusDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#55A47B' },
  statusDotError: { backgroundColor: '#C75C55' },
  statusText: { flex: 1, color: '#53645B', fontSize: 12, lineHeight: 17 },
  footerText: { color: '#74817B', fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 12 },
});
