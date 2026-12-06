# Configuración para terminar la puesta en marcha

## 1. Probar el prototipo en modo local
1. Instala Node.js LTS y Expo Go en tu Android.
2. Descomprime el ZIP y abre una terminal en la carpeta del proyecto.
3. Ejecuta `npm install`.
4. Ejecuta `npx expo start`.
5. Escanea el QR con Expo Go.

Sin Firebase configurado, el proyecto funciona en modo local: no hay registro real ni sincronización entre dispositivos.

## 2. Activar cuentas reales y sincronización
1. Crea un proyecto en Firebase Console.
2. Añade una aplicación web dentro del proyecto Firebase (la configuración web se utiliza también desde Expo).
3. En Authentication > Sign-in method, activa Email/Password.
4. En Firestore Database, crea una base de datos.
5. Copia la configuración de Firebase a un archivo `.env` en la raíz:

```env
EXPO_PUBLIC_FIREBASE_API_KEY=tu_api_key
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=tu_proyecto.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=tu_proyecto
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=tu_proyecto.firebasestorage.app
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=tu_sender_id
EXPO_PUBLIC_FIREBASE_APP_ID=tu_app_id
```

6. Reinicia Expo después de crear `.env` (`npx expo start -c`).

### Reglas recomendadas de Firestore
Configura reglas para que cada usuario solo pueda leer y modificar su documento:

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

No publiques una base de datos con reglas abiertas.

## 3. Conectar IA real
El asistente tiene respuestas demostrativas si no se configura un endpoint. Para IA generativa real, crea un backend (por ejemplo, Cloud Functions o un servidor propio) que:
- Reciba `POST` JSON con `message` y `context`.
- Verifique el token de autenticación del usuario.
- Aplique límites de uso y validación de entradas.
- Llame al proveedor de IA usando la clave secreta solo en el servidor.
- Devuelva JSON: `{ "reply": "respuesta para el estudiante" }`.

Después añade al `.env`:
```env
EXPO_PUBLIC_AI_ENDPOINT=https://tu-dominio-seguro.example/api/chat
```
No pongas claves privadas de proveedores de IA en la app móvil ni en variables `EXPO_PUBLIC_*`.

## 4. Generar APK Android
1. Instala EAS CLI: `npm install -g eas-cli`
2. Inicia sesión: `eas login`
3. Ejecuta `eas build:configure`.
4. Usa un perfil APK de prueba en `eas.json`:

```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "android": { "buildType": "apk" }
    }
  }
}
```

5. Ejecuta `eas build -p android --profile preview`.
La compilación se realiza en los servicios de Expo y requiere una cuenta y aceptar sus condiciones.

## 5. Alcance y privacidad
- La app registra horas y calidad subjetiva del sueño; no mide etapas del sueño.
- Las estadísticas son descriptivas, no predicen notas ni diagnostican trastornos.
- No sustituye orientación médica o psicológica.
- Antes de usarla en una investigación universitaria, prepara consentimiento informado, política de privacidad y aprobación institucional que corresponda.
