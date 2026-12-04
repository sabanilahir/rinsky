import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rinsky.orderapp',
  appName: 'Rinsky Pesanan',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      iconColor: '#f59e0b'
    }
  }
};

export default config;
