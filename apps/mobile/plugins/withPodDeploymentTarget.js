// Xcode 26+ (ported from the parallel native-app session) rejects pods that target iOS < 15. Raise every pod target at install time.
const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const MARK = "# lyfos: raise pod deployment targets";
const PATCH = `
    ${MARK}
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        if c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 15.1
          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
        end
      end
    end`;

module.exports = (config) =>
  withDangerousMod(config, ["ios", (cfg) => {
    const file = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
    let src = fs.readFileSync(file, "utf8");
    if (!src.includes(MARK)) {
      src = src.replace(/post_install do \|installer\|\n/, (m) => m + PATCH + "\n");
      fs.writeFileSync(file, src);
    }
    return cfg;
  }]);
