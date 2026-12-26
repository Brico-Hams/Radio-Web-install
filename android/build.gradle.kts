plugins {
    id("com.android.application") version "9.5.3" apply false
    id("com.android.library") version "9.5.3" apply false
    // AGP compiles Kotlin itself; this only pins the compiler version it uses.
    id("org.jetbrains.kotlin.android") version "2.5.0" apply false
}
