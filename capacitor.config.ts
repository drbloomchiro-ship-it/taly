import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.taly.app",
  appName: "TALY",
  webDir: "dist",
  bundledWebRuntime: false,
  ios: {
    contentInset: "always",
    backgroundColor: "#060913",
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
};

export default config;
