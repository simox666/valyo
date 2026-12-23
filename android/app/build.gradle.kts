import java.util.Properties

// App Android de Valyo : une « activité web de confiance ». L'app n'a aucun code à elle : elle ouvre
// www.valyo.si en plein écran dans le moteur de Chrome, ce qui donne tel quel la radio en arrière-plan,
// les notifications du site et la session du navigateur. Le plein écran (sans barre d'adresse) tient au
// fichier /.well-known/assetlinks.json du site, qui doit citer l'empreinte de la clé de signature.

plugins {
    id("com.android.application")
}

// Clé d'envoi vers Google Play : chemin et mots de passe dans keystore.properties, hors du dépôt.
val keys = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

android {
    namespace = "si.valyo.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "si.valyo.app"
        minSdk = 26
        targetSdk = 36
        // À augmenter de 1 à chaque envoi sur Google Play.
        versionCode = 1
        versionName = "1.0"
    }

    signingConfigs {
        if (keys.getProperty("storeFile") != null) {
            create("envoi") {
                storeFile = file(keys.getProperty("storeFile"))
                storePassword = keys.getProperty("storePassword")
                keyAlias = keys.getProperty("keyAlias")
                keyPassword = keys.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("envoi")
        }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
