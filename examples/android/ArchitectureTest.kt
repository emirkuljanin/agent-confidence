package com.example.architecture

import com.lemonappdev.konsist.api.Konsist
import com.lemonappdev.konsist.api.declaration.KoFileDeclaration
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * The rules from AGENTS.md -> Layering. Put this in a JVM test module of its own, and let the app's build depend on
 * its test task: then a broken rule breaks the build. Change the packages and folders to yours.
 */
class ArchitectureTest {
    private val files = Konsist.scopeFromProject().files.filterNot { "/architecture-tests/" in it.unixPath }
    private val production = files.filterNot { file ->
        file.sourceSetName.contains("test", ignoreCase = true) || "/core-testing/" in file.unixPath
    }

    @Test
    fun `the domain knows no platform and no data layer`() = rule(
        name = "domain code has no Android, network or database imports",
        docs = "android-architecture skill -> Layers",
        violations = production.filter { "/domain/" in it.unixPath }
            .importing("android.", "androidx.", "retrofit2.", "io.ktor.", "com.example.data."),
    )

    @Test
    fun `screens see no DTOs`() = rule(
        name = "UI code uses domain models, never DTOs or database entities",
        docs = "android-architecture skill -> Layers",
        violations = production.filter { "/ui/" in it.unixPath }.importing("com.example.data.dto.", "com.example.data.db."),
    )

    @Test
    fun `features do not know each other`() = rule(
        name = "a feature module never imports another feature",
        docs = "android-architecture skill -> Layers",
        violations = production.mapNotNull { file ->
            val own = Regex("/feature/([^/]+)/").find(file.unixPath)?.groupValues?.get(1) ?: return@mapNotNull null
            file.imports.map { it.name }
                .firstOrNull { it.startsWith("com.example.feature.") && it.split(".")[3] != own }
                ?.let { "${file.unixPath} imports $it" }
        },
    )

    @Test
    fun `logging goes through our logger`() = rule(
        name = "no android.util.Log and no println: our logger redacts",
        docs = "secrets-and-privacy skill",
        violations = production.importing("android.util.Log") +
            production.filter { Regex("""\bprintln\(""").containsMatchIn(it.text) }.map { "${it.unixPath} uses println" },
    )

    private fun List<KoFileDeclaration>.importing(vararg forbidden: String) = flatMap { file ->
        file.imports.map { it.name }.filter { name -> forbidden.any(name::startsWith) }
            .map { "${file.unixPath} imports $it" }
    }

    private val KoFileDeclaration.unixPath get() = path.replace('\\', '/')

    private fun rule(name: String, docs: String, violations: List<String>) = assertTrue(violations.isEmpty()) {
        "Architecture rule broken: $name\nSee: $docs\n" + violations.sorted().joinToString("\n") { "  - $it" }
    }
}
