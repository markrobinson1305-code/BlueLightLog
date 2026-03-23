const path = require("path");
const { spawn } = require("child_process");

const projectRoot = path.resolve(__dirname, "..");
const androidDir = path.join(projectRoot, "android");
const isWindows = process.platform === "win32";
const gradleCmd = isWindows ? "gradlew.bat" : "gradlew";
const gradlePath = path.join(androidDir, gradleCmd);

const child = spawn(gradlePath, ["app:bundleRelease"], {
  cwd: androidDir,
  stdio: "inherit",
  shell: isWindows,
});

child.on("exit", (code) => process.exit(code ?? 0));
