const sharp = require("sharp");
const path = require("path");
const fs = require("fs");

const projectRoot = path.resolve(__dirname, "..");
const iconPath = path.join(projectRoot, "assets", "icon.png");
const fillScale = 1.08; // zoom in so graphic fills more (crop to center)
const borderPercent = 0.02; // 2% white border

async function main() {
  const img = sharp(iconPath);
  const { width, height } = await img.metadata();
  const size = Math.min(width, height);

  // 1) Zoom in: scale up and take center crop so the graphic fills more of the frame
  const scaled = Math.round(size * fillScale);
  const offset = Math.round((scaled - size) / 2);
  const zoomed = await img
    .resize(scaled, scaled, { fit: "fill" })
    .extract({ left: Math.max(0, offset), top: Math.max(0, offset), width: size, height: size })
    .toBuffer();

  // 2) Add small white border: paste zoomed icon at inset so white shows around edges
  const border = Math.round(size * borderPercent);
  const inner = size - 2 * border;
  const zoomedToFit = await sharp(zoomed).resize(inner, inner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } }).toBuffer();

  await sharp({
    create: { width: size, height: size, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .composite([{ input: zoomedToFit, left: border, top: border }])
    .png()
    .toFile(iconPath);

  console.log("Icon updated: graphic fills more space with small white border.");

  // Copy to Android drawable
  const drawableDir = path.join(projectRoot, "android", "app", "src", "main", "res", "drawable");
  if (fs.existsSync(drawableDir)) {
    const destLauncher = path.join(drawableDir, "ic_launcher.png");
    const destRound = path.join(drawableDir, "ic_launcher_round.png");
    fs.copyFileSync(iconPath, destLauncher);
    fs.copyFileSync(iconPath, destRound);
    console.log("Copied to android drawable.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
