const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const buildGradlePath = path.join(projectRoot, "android", "app", "build.gradle");
const appJsonPath = path.join(projectRoot, "app.json");

// Read and bump build.gradle
let buildGradle = fs.readFileSync(buildGradlePath, "utf8");
const versionCodeMatch = buildGradle.match(/versionCode\s+(\d+)/);
const versionNameMatch = buildGradle.match(/versionName\s+"([^"]+)"/);

if (!versionCodeMatch || !versionNameMatch) {
  console.error("Could not find versionCode or versionName in build.gradle");
  process.exit(1);
}

const nextCode = parseInt(versionCodeMatch[1], 10) + 1;
const parts = versionNameMatch[1].split(".");
const patch = parseInt(parts[parts.length - 1], 10);
parts[parts.length - 1] = String(isNaN(patch) ? 1 : patch + 1);
const nextName = parts.join(".");

buildGradle = buildGradle.replace(/versionCode\s+\d+/, `versionCode ${nextCode}`);
buildGradle = buildGradle.replace(/versionName\s+"[^"]+"/, `versionName "${nextName}"`);
fs.writeFileSync(buildGradlePath, buildGradle);

// Read and bump app.json
const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
appJson.expo.version = nextName;
appJson.expo.android.versionCode = nextCode;
fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2));

console.log(`Bumped to versionCode ${nextCode}, versionName "${nextName}"`);
console.log("Run the release build next (e.g. cd android && .\\gradlew.bat app:bundleRelease)");