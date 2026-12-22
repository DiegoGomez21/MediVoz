import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  // Dirección pública, por ejemplo https://medivoz.midominio.com. Hace falta para la imagen al compartir.
  site: process.env.SITE_URL,
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "always" },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Wix Madefor Display",
      cssVariable: "--fuente",
      fallbacks: ["Arial", "sans-serif"],
      options: {
        variants: [
          { src: ["./node_modules/@fontsource-variable/wix-madefor-display/files/wix-madefor-display-latin-wght-normal.woff2"], weight: "400 800", style: "normal" }
        ]
      }
    }
  ]
});
