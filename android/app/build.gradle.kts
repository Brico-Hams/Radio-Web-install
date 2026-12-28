plugins {
    id("com.android.application")
}
android {
    namespace = "org.bricohams.radio"
    compileSdk = 35
    defaultConfig {
        applicationId = "org.bricohams.radicodex"
        minSdk = 26
        targetSdk = 35
        versionCode = 31
        versionName = "1.8.6"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures { buildConfig = true }
    // fdroid: store build without the OTA self-updater; github: signed APK with the OTA channel (android/OTA.md).
    flavorDimensions += "distribution"
    productFlavors {
        create("fdroid") {
            dimension = "distribution"
            buildConfigField("boolean", "OTA_ENABLED", "false")
        }
        create("github") {
            dimension = "distribution"
            buildConfigField("boolean", "OTA_ENABLED", "true")
        }
    }
    // Reproducible builds: no Google dependency blob in the APK and no VCS info (both vary with the build checkout).
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
    val releaseSigningEnv = listOf(
        "RADICODEX_KEYSTORE_PATH",
        "RADICODEX_KEYSTORE_PASSWORD",
        "RADICODEX_KEY_ALIAS",
        "RADICODEX_KEY_PASSWORD"
    ).associateWith { System.getenv(it).orEmpty() }
    val releaseSigningReady = releaseSigningEnv.values.all { it.isNotEmpty() }
    signingConfigs {
        if (releaseSigningReady) {
            create("release") {
                storeFile = file(releaseSigningEnv.getValue("RADICODEX_KEYSTORE_PATH"))
                storePassword = releaseSigningEnv.getValue("RADICODEX_KEYSTORE_PASSWORD")
                keyAlias = releaseSigningEnv.getValue("RADICODEX_KEY_ALIAS")
                keyPassword = releaseSigningEnv.getValue("RADICODEX_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        // Debug builds install beside the signed release app instead of clashing with its signature.
        getByName("debug") {
            applicationIdSuffix = ".debug"
        }
        getByName("release") {
            // TODO: enable isMinifyEnabled once keep rules exist for the reflection/serialization paths (none in the project yet).
            vcsInfo.include = false
            if (releaseSigningReady) signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions {
        unitTests.isReturnDefaultValues = false
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.maxHeapSize = "2g"
            it.forkEvery = 100
        }
    }
}
/** Repository files that ship in the APK: copied at build time, never committed under assets. */
abstract class SyncBundledAssets : DefaultTask() {
    @get:Internal abstract val repository: DirectoryProperty
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE) abstract val sources: ConfigurableFileCollection
    @get:OutputDirectory abstract val output: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations

    @TaskAction fun sync() {
        files.sync {
            into(output)
            // The regional template datasets live once in data/channel-templates.
            from(repository.dir("data/channel-templates")) {
                into("channel-templates")
                include("*.json")
                exclude("*-passes.json", "satellites.json")
            }
            // Prebuilt per-radio repeater files; README.md stays out of the APK.
            from(repository.dir("templates/repeaters")) {
                into("repeater-templates")
                exclude("README.md")
            }
            // The antenna designer is the desktop one; antenna-android.html is its offline host page (served as antenna/index.html).
            from(repository) {
                into("antenna")
                include("antenna-core.js", "antenna-ui.js", "antenna-worker.js", "antenna.css", "styles.css", "ui-i18n.js", "ui-translations.js", "antenna-android.html")
                rename("antenna-android.html", "index.html")
            }
        }
    }
}
val syncBundledAssets by tasks.registering(SyncBundledAssets::class) {
    val root = rootProject.projectDir.resolve("..")
    repository.set(root)
    sources.from(root.resolve("data/channel-templates"), root.resolve("templates/repeaters"))
    sources.from(listOf("antenna-core.js", "antenna-ui.js", "antenna-worker.js", "antenna.css", "styles.css", "ui-i18n.js", "ui-translations.js", "antenna-android.html").map(root::resolve))
}
androidComponents.onVariants { it.sources.assets?.addGeneratedSourceDirectory(syncBundledAssets, SyncBundledAssets::output) }
dependencies {
    implementation(project(":station-core"))
    implementation("com.github.mik3y:usb-serial-for-android:3.9.0")
    implementation("org.mozilla:rhino:1.7.15")
    implementation("com.google.zxing:core:3.6.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
