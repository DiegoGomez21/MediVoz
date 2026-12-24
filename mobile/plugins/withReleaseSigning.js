const { withAppBuildGradle } = require("expo/config-plugins");

// `android/` se genera en cada compilación, así que la firma propia se agrega aquí. La llave y su clave viven
// fuera del repositorio: carpeta MEDIVOZ_SIGNING_DIR o ~/medivoz-firma, con `firma.properties` y el .jks.
// Sin ellas la compilación de publicación falla: un instalador con la llave de pruebas no se podría actualizar.
const SIGNING = `
    def medivozSigningDir = new File(System.getenv('MEDIVOZ_SIGNING_DIR') ?: "\${System.getProperty('user.home')}/medivoz-firma")
    def medivozSigningFile = new File(medivozSigningDir, 'firma.properties')
    def medivozSigning = new Properties()
    if (medivozSigningFile.exists()) {
        medivozSigningFile.withInputStream { medivozSigning.load(it) }
    }
    gradle.taskGraph.whenReady { graph ->
        if (!medivozSigningFile.exists() && graph.allTasks.any { it.name in ['packageRelease', 'signReleaseBundle'] }) {
            throw new GradleException("Falta la firma de MediVoz: \${medivozSigningFile}")
        }
    }
    signingConfigs {
        release {
            if (medivozSigningFile.exists()) {
                storeFile new File(medivozSigningDir, medivozSigning['storeFile'])
                storePassword medivozSigning['storePassword']
                keyAlias medivozSigning['keyAlias']
                keyPassword medivozSigning['storePassword']
            }
        }`;

function replaceOnce(text, pattern, replacement) {
  if (!pattern.test(text)) {
    throw new Error("withReleaseSigning: la plantilla de Android cambió; revisa la firma.");
  }
  return text.replace(pattern, replacement);
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (gradle) => {
    if (!gradle.modResults.contents.includes("medivozSigningDir")) {
      const withConfig = replaceOnce(gradle.modResults.contents, /\n {4}signingConfigs \{/, () => SIGNING);
      gradle.modResults.contents = replaceOnce(withConfig, /(\n {8}release \{(?:\s*\/\/[^\n]*)*\s*)signingConfig signingConfigs\.debug/, "$1signingConfig signingConfigs.release");
    }
    return gradle;
  });
};
