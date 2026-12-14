Pod::Spec.new do |s|
  s.name           = 'LyfosKdf'
  s.version        = '1.0.0'
  s.summary        = 'Native Argon2id + PBKDF2 for Lyfos'
  s.homepage       = 'https://lyfos.in'
  s.license        = { :type => 'Apache-2.0 / CC0 (Argon2 reference code)' }
  s.author         = 'Ganura Labs'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'

  s.source_files = 'LyfosKdfModule.swift', 'LyfosArgon2.{h,c}', 'argon2/include/argon2.h', 'argon2/src/**/*.{c,h}'
  s.public_header_files = 'LyfosArgon2.h'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) ARGON2_NO_THREADS=1',
    'HEADER_SEARCH_PATHS' => '$(inherited) "$(PODS_TARGET_SRCROOT)/argon2/include" "$(PODS_TARGET_SRCROOT)/argon2/src"',
    'GCC_OPTIMIZATION_LEVEL' => '3',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
