import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm") version "2.5.0"
    `java-library`
    `maven-publish`
    signing
}

group = "org.hexzone"
version = "1.0.0-rc.1" // x-release-please-version

repositories {
    mavenCentral()
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
    withSourcesJar()
    withJavadocJar()
}

kotlin {
    explicitApi()
    jvmToolchain(21)
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // Zero third-party runtime dependencies (Kotlin stdlib and JVM only)
    testImplementation(platform("org.junit:junit-bom:5.14.5"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    testImplementation("org.json:json:20261213")
}

tasks.jar {
    from(layout.projectDirectory.file("LICENSE")) {
        into("META-INF")
    }
}

tasks.test {
    useJUnitPlatform()
    testLogging {
        events("passed", "skipped", "failed")
    }
}

publishing {
    publications {
        create<MavenPublication>("mavenJava") {
            artifactId = "hexzone-kotlin"
            from(components["java"])

            pom {
                name.set("Hexzone Kotlin SDK")
                description.set("Zero-dependency Kotlin (JVM) implementation of the Hexzone hierarchical spherical zoning system.")
                url.set("https://hexzone.org")
                licenses {
                    license {
                        name.set("Apache License, Version 2.0")
                        url.set("https://www.apache.org/licenses/LICENSE-2.0.txt")
                    }
                }
                developers {
                    developer {
                        id.set("hexzone")
                        name.set("Hexzone Contributors")
                        url.set("https://github.com/ehmjayy/hexzone")
                    }
                }
                scm {
                    connection.set("scm:git:git://github.com/ehmjayy/hexzone.git")
                    developerConnection.set("scm:git:ssh://github.com/ehmjayy/hexzone.git")
                    url.set("https://github.com/ehmjayy/hexzone")
                }
            }
        }
    }

    repositories {
        maven {
            name = "localStaging"
            url = layout.buildDirectory.dir("staging-deploy").get().asFile.toURI()
        }
    }
}

signing {
    val signingKey = providers.environmentVariable("MAVEN_GPG_SIGNING_KEY").orNull
    val signingPassword = providers.environmentVariable("MAVEN_GPG_SIGNING_PASSWORD").orNull
    isRequired = !signingKey.isNullOrBlank()
    if (!signingKey.isNullOrBlank()) {
        useInMemoryPgpKeys(signingKey, signingPassword ?: "")
        sign(publishing.publications["mavenJava"])
    }
}
