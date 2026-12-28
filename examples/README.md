# Examples

Copy what fits, and change it. The Kotlin rules are a general version of rules that ran in a real build. **The Swift rules and the CI files are templates that haven't run in a project.**

| File | For |
|---|---|
| [android/ArchitectureTest.kt](android/ArchitectureTest.kt) | Layering rules as tests, with [Konsist](https://github.com/LemonAppDev/konsist) |
| [ios/swiftlint.yml](ios/swiftlint.yml) | The same idea with SwiftLint's custom rules |
| [ci/android.yml](ci/android.yml), [ci/ios.yml](ci/ios.yml) | GitHub Actions: checks first, then the build |
| [make-sample.mjs](make-sample.mjs) | Makes the made-up log and report |

A rule that fails should say three things: what's wrong, where, and which document explains it. Agents read that message and act on it. **Weakening a rule is a hard stop:** the owner decides.
