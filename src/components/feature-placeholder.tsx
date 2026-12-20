import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface FeaturePlaceholderProps {
  icon: string;
  eyebrow: string;
  title: string;
  description: string;
}

export function FeaturePlaceholder({
  icon,
  eyebrow,
  title,
  description,
}: FeaturePlaceholderProps) {
  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.content}>
        <View style={styles.iconCircle}>
          <Text style={styles.icon}>{icon}</Text>
        </View>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        <View style={styles.note}>
          <Text style={styles.noteText}>Esta sección forma parte del MVP y la implementaremos paso a paso.</Text>
        </View>
        <Link href="/" asChild>
          <Pressable style={styles.button}>
            <Text style={styles.buttonText}>Volver al plano</Text>
          </Pressable>
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F4ED' },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28, gap: 12 },
  iconCircle: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#E4F0E9', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  icon: { fontSize: 34 },
  eyebrow: { color: '#74817B', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  title: { color: '#124638', fontSize: 27, fontWeight: '700', textAlign: 'center' },
  description: { color: '#68766F', fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 },
  note: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginTop: 6, maxWidth: 380 },
  noteText: { color: '#74817B', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 14, backgroundColor: '#124638', paddingHorizontal: 24, justifyContent: 'center', marginTop: 8 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
