// Pure helper (no native imports, so node tests can load it).
// NOT SAFE FOR RELEASE: a test build creates Android Keystore keys WITHOUT user authentication and
// shows no BiometricPrompt. The native module exposes the build-time flag as the constant `isTestBuild`
// (android/build.gradle LYFOS_TEST_BUILD). iOS and builds without the module read as false.
export function readTestBuildFlag(native: unknown): boolean {
  return (native as { isTestBuild?: unknown } | null | undefined)?.isTestBuild === true;
}
