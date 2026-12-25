plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.tauri.installreferrer"
    compileSdk = 36

    defaultConfig {
        minSdk = 24

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
}

dependencies {
    // Google Play Install Referrer API — lives here (the plugin module),
    // not in the app's build.gradle.kts, since this is the module that
    // actually uses `InstallReferrerClient`.
    implementation("com.android.installreferrer:installreferrer:2.2")

    implementation(project(":tauri-android"))
}
