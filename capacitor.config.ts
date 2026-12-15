import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.noteku.app',
  appName: 'Noteku',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_noteku',
      iconColor: '#6366F1',
      sound: 'agenda_alarm.wav',
    },
  },
};

export default config;
