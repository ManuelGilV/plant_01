import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PlantProfile } from '@/domain/types';
import { removePlantProfile, getSavedPlants } from '@/features/plants/storage';

export default function PlantsScreen() {
  const [plants, setPlants] = useState<PlantProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setIsLoading(true);
      void getSavedPlants()
        .then((items) => {
          if (active) setPlants(items);
        })
        .catch(() => {
          if (active) setPlants([]);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  function confirmDelete(plant: PlantProfile) {
    Alert.alert(
      'Eliminar planta',
      'Se quitará ' + (plant.identity.commonName ?? 'esta planta') + ' de la colección de este iPhone.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void removePlantProfile(plant.id).then(setPlants);
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.content}>
          <Text style={styles.eyebrow}>COLECCIÓN LOCAL</Text>
          <View style={styles.titleRow}>
            <View style={styles.titleCopy}>
              <Text style={styles.title}>Mis plantas</Text>
              <Text style={styles.subtitle}>Fichas guardadas en este iPhone</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Añadir planta"
              onPress={() => router.push('/scan')}
              style={styles.addButton}>
              <Text style={styles.addGlyph}>＋</Text>
            </Pressable>
          </View>

          {isLoading ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Cargando colección…</Text>
            </View>
          ) : plants.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyPlant}>🪴</Text>
              <Text style={styles.emptyTitle}>Aún no has añadido plantas</Text>
              <Text style={styles.emptyText}>Fotografía una planta o la etiqueta del vivero para crear su ficha de cuidados.</Text>
              <Pressable onPress={() => router.push('/scan')} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Escanear una planta</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.list}>
              {plants.map((plant) => {
                const photo = plant.photos[0]?.uri;
                const name = plant.identity.commonName ?? plant.identity.scientificName ?? 'Planta sin nombre';
                return (
                  <View key={plant.id} style={styles.plantCard}>
                    <View style={styles.plantHeader}>
                      {photo ? (
                        <Image source={{ uri: photo }} style={styles.photo} />
                      ) : (
                        <View style={styles.photoPlaceholder}>
                          <Text style={styles.photoGlyph}>🪴</Text>
                        </View>
                      )}
                      <View style={styles.plantCopy}>
                        <Text style={styles.plantName}>{name}</Text>
                        {plant.identity.scientificName ? (
                          <Text style={styles.scientificName}>{plant.identity.scientificName}</Text>
                        ) : null}
                        <Text style={styles.lightLine}>Luz: {lightLabel(plant.light.preferredBand)}</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={'Eliminar ' + name}
                        onPress={() => confirmDelete(plant)}
                        style={styles.deleteButton}>
                        <Text style={styles.deleteText}>×</Text>
                      </Pressable>
                    </View>
                    <View style={styles.careBlock}>
                      <Text style={styles.careHeading}>Riego</Text>
                      <Text style={styles.careText}>{plant.watering.guidance || 'Sin indicaciones todavía.'}</Text>
                    </View>
                    <View style={styles.toxicityBadge}>
                      <Text style={styles.toxicityText}>
                        {toxicityLabel(plant.toxicity.cats, plant.toxicity.dogs)}
                      </Text>
                    </View>
                    {plant.careNotes?.length ? (
                      <Text style={styles.noteText}>{plant.careNotes[0]}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}

          <View style={styles.disclaimer}>
            <Text style={styles.disclaimerText}>
              Confirma las identificaciones y revisa las indicaciones del vivero. La toxicidad para mascotas es orientativa; ante ingestión, contacta con un veterinario.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function lightLabel(value: PlantProfile['light']['preferredBand']) {
  switch (value) {
    case 'low': return 'poca luz';
    case 'medium': return 'media';
    case 'bright_indirect': return 'indirecta brillante';
    case 'direct_sun': return 'sol directo';
  }
}

function toxicityLabel(cats: PlantProfile['toxicity']['cats'], dogs: PlantProfile['toxicity']['dogs']) {
  if (cats === 'reported_toxic' || dogs === 'reported_toxic' || cats === 'high' || dogs === 'high') {
    return '⚠️ Registrada como tóxica para mascotas';
  }
  if (cats === 'reported_non_toxic' && dogs === 'reported_non_toxic') {
    return '✓ Registrada como no tóxica para perros y gatos';
  }
  return 'Toxicidad para mascotas: sin verificar';
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F4ED' },
  scrollContent: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 30 },
  content: { width: '100%', maxWidth: 620, gap: 15 },
  eyebrow: { color: '#74817B', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleCopy: { gap: 3 },
  title: { color: '#124638', fontSize: 29, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: '#74817B', fontSize: 13 },
  addButton: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#124638', alignItems: 'center', justifyContent: 'center' },
  addGlyph: { color: '#FFFFFF', fontSize: 28, lineHeight: 32, marginTop: -3 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22, alignItems: 'center', gap: 10 },
  emptyPlant: { fontSize: 42 },
  emptyTitle: { color: '#173B32', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: '#74817B', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  primaryButton: { backgroundColor: '#124638', minHeight: 47, borderRadius: 13, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', marginTop: 4 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  list: { gap: 12 },
  plantCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, gap: 11 },
  plantHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  photo: { width: 62, height: 62, borderRadius: 14, backgroundColor: '#E8ECE7' },
  photoPlaceholder: { width: 62, height: 62, borderRadius: 14, backgroundColor: '#E9F0E9', alignItems: 'center', justifyContent: 'center' },
  photoGlyph: { fontSize: 29 },
  plantCopy: { flex: 1, gap: 3 },
  plantName: { color: '#124638', fontSize: 16, fontWeight: '700' },
  scientificName: { color: '#74817B', fontSize: 11, fontStyle: 'italic' },
  lightLine: { color: '#53645B', fontSize: 11 },
  deleteButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  deleteText: { color: '#9B756F', fontSize: 24 },
  careBlock: { borderRadius: 12, backgroundColor: '#F6F8F3', padding: 11, gap: 3 },
  careHeading: { color: '#173B32', fontSize: 11, fontWeight: '700' },
  careText: { color: '#53645B', fontSize: 12, lineHeight: 17 },
  toxicityBadge: { alignSelf: 'flex-start', borderRadius: 10, backgroundColor: '#F7F1E4', paddingHorizontal: 9, paddingVertical: 6 },
  toxicityText: { color: '#74623D', fontSize: 10, fontWeight: '600' },
  noteText: { color: '#74817B', fontSize: 11, lineHeight: 16 },
  disclaimer: { backgroundColor: '#EBE9DF', borderRadius: 13, padding: 12 },
  disclaimerText: { color: '#59665E', fontSize: 10, lineHeight: 15 },
});
