# Cejalia

App de Android para probar formas de cejas sobre una foto. El análisis facial (MediaPipe Face Mesh, licencia Apache 2.0) viene dentro de la app y funciona sin conexión.

- `src/engine.js`: medición, borrado de vello y dibujo de las cejas
- `src/app.js`, `src/app.css`, `src/index.html`: interfaz
- `android/`: proyecto de Android (`com.cejalia.app`, Android 10 o superior, API objetivo 36)
- `docs/index.html`: política de privacidad
- `play-store/`: textos y gráficos de la ficha

## Compilar

En GitHub, el flujo **Compilar Cejalia** genera un APK de prueba y, si existe la clave, el AAB y el APK firmados. La clave va en dos secretos en Settings > Secrets and variables > Actions: `CEJALIA_KEYSTORE_BASE64` y `CEJALIA_KEYSTORE_PASSWORD`.

En un computador con Node 22, Java 21 y el SDK de Android:

    npm ci
    npm run sync
    cd android
    ./gradlew bundleRelease

Sin las variables `CEJALIA_KEYSTORE` y `CEJALIA_KEYSTORE_PASSWORD`, el resultado queda sin firmar. Cada versión que subas a Play debe tener un `CEJALIA_VERSION_CODE` mayor que el anterior.
