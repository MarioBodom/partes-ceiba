import java.util.Properties

plugins {
    id("com.android.application")
}

// Firma de la app: android/firma/partes-ceiba.jks (+ firma.properties con las contraseñas).
// La carpeta "firma" NO se sube a GitHub. Sin ella, Android Studio firma con su clave de pruebas
// y esa versión no se puede instalar encima de la que ya tienen los técnicos.
val carpetaFirma = rootProject.file("firma")
val almacen = File(carpetaFirma, "partes-ceiba.jks")
val propsFirma = Properties().apply {
    val f = File(carpetaFirma, "firma.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.ceiba.partes"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.ceiba.partes"
        minSdk = 26
        targetSdk = 34
        versionCode = 3
        versionName = "1.2"
    }

    signingConfigs {
        if (almacen.exists()) {
            create("partes") {
                storeFile = almacen
                storePassword = propsFirma.getProperty("storePassword", "")
                keyAlias = propsFirma.getProperty("keyAlias", "partes")
                keyPassword = propsFirma.getProperty("keyPassword", "")
            }
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            if (almacen.exists()) signingConfig = signingConfigs.getByName("partes")
        }
        getByName("debug") {
            if (almacen.exists()) signingConfig = signingConfigs.getByName("partes")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

dependencies {
    // OkHttp 3.12 + Okio 1.17 (WebSocket con el servidor del hotel), incluidas en app/libs
    implementation(fileTree(mapOf("dir" to "libs", "include" to listOf("*.jar"))))
}
