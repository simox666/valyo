# App Android de Valyo

Une « activité web de confiance » : l'app ouvre www.valyo.si en plein écran dans le moteur de Chrome.
Elle n'a aucun code à elle ; tout est dans `app/src/main/AndroidManifest.xml` et `app/build.gradle.kts`.

- Identifiant : `si.valyo.app` (définitif sur Google Play).
- Radio en arrière-plan, notifications et session : ce sont ceux du site, sans rien de particulier.
- Plein écran et liens valyo.si : dépendent de `/.well-known/assetlinks.json` côté site, alimenté par la
  variable `ANDROID_CERT_SHA256` (empreinte de la clé d'envoi et, une fois connue, celle de Google Play).

## Fabriquer le fichier pour Google Play

```bash
cd android
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
./gradlew bundleRelease     # → app/build/outputs/bundle/release/app-release.aab
```

Avant chaque nouvel envoi, augmenter `versionCode` de 1 dans `app/build.gradle.kts`.

## Clé d'envoi

Elle est hors du dépôt, dans `~/valyo-cles-android/` (fichier `.jks` et son mot de passe). `keystore.properties`
(ignoré par git) indique où la trouver. À sauvegarder : sans elle, il faut demander à Google d'en enregistrer une autre.
