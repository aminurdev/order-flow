const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Enables android:usesCleartextTraffic="true" on <application> so preview/release
 * APK builds can communicate with local/LAN HTTP API servers (e.g. http://10.0.2.2:8081
 * or http://192.168.x.x:8081) without hitting CLEARTEXT network security policy errors.
 */
function withAndroidCleartextTraffic(config) {
  return withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return modConfig;
  });
}

module.exports = withAndroidCleartextTraffic;
