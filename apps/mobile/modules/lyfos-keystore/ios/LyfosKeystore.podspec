Pod::Spec.new do |s|
  s.name           = 'LyfosKeystore'
  s.version        = '0.0.1'
  s.summary        = 'SPIKE: Keychain and Secure Enclave probes for Lyfos'
  s.homepage       = 'https://lyfos.in'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'Ganura Labs'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'

  s.source_files = 'LyfosKeystoreModule.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
