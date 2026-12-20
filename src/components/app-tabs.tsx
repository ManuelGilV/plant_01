import { NativeTabs } from 'expo-router/native-tabs';

const forestGreen = '#124638';

export default function AppTabs() {
  return (
    <NativeTabs
      backgroundColor="#F6F4ED"
      indicatorColor="#E4F0E9"
      labelStyle={{ selected: { color: forestGreen } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="map" md="map" />
        <NativeTabs.Trigger.Label>Plano</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="scan">
        <NativeTabs.Trigger.Icon sf="camera.viewfinder" md="photo_camera" />
        <NativeTabs.Trigger.Label>Escanear</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="plants">
        <NativeTabs.Trigger.Icon sf="leaf" md="spa" />
        <NativeTabs.Trigger.Label>Plantas</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
        <NativeTabs.Trigger.Label>Ajustes</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
