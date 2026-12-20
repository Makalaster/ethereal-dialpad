import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // same id as the existing Play Store listing so the Capacitor build can ship as an update
  appId: 'com.makalaster.ethereal_dialpad',
  appName: 'Ethereal Dialpad',
  webDir: 'dist',
  backgroundColor: '#000000',
};

export default config;
