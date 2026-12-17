# Valyo pour iPhone

Une enveloppe native autour du site `https://www.valyo.si` : le site reste la seule base de code du produit.

## Ce que l'app ajoute au site

- La radio continue écran verrouillé et en arrière-plan (mode audio), avec les commandes de l'écran verrouillé.
- Les liens de valyo.si s'ouvrent dans l'app (liens universels), dont le lien de connexion reçu par e-mail.
- Les autres sites s'ouvrent dans une feuille Safari, sans quitter l'app.
- Tirer pour rafraîchir, retour par glissement, écran « Pas de connexion ».
- Le site reconnaît l'app à la mention `ValyoApp/<version>` dans l'identité du navigateur.

## Fichiers

- `Valyo/ValyoApp.swift` : démarrage, écran racine, écran hors ligne.
- `Valyo/Browser.swift` : la vue web et ses règles (hôtes autorisés, liens externes, dialogues, micro).
- `Info.plist`, `Valyo.entitlements` : mode audio, textes d'autorisation, domaines associés.
- `Valyo.xcodeproj` : tout fichier ajouté dans `Valyo/` est pris en compte sans modifier le projet.

Identifiant de l'app : `si.valyo.app`. iOS 16 au minimum.

## Compiler

    xcodebuild -project Valyo.xcodeproj -target Valyo -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO build

Pour un iPhone ou l'App Store : ouvrir le projet dans Xcode, choisir l'équipe dans « Signing & Capabilities ».

## Côté site

La variable `APPLE_TEAM_ID` (Railway) active `/.well-known/apple-app-site-association`, nécessaire aux liens universels.
