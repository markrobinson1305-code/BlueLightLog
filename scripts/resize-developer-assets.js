/**
 * Resize Play Console developer profile assets to exact required dimensions.
 * Run: node scripts/resize-developer-assets.js
 */
const sharp = require("sharp");
const path = require("path");
const fs = require("fs");

const assetsDir = path.join(__dirname, "..", "assets");
const headerPath = path.join(assetsDir, "developer-header-4096x2304.png");
const headerOut = path.join(assetsDir, "developer-header-4096x2304.jpg");

async function run() {
  if (!fs.existsSync(headerPath)) {
    console.error("Missing:", headerPath);
    process.exit(1);
  }

  await sharp(headerPath)
    .jpeg({ quality: 82 })
    .toFile(headerOut);
  const stat = fs.statSync(headerOut);
  const sizeMB = (stat.size / 1024 / 1024).toFixed(2);
  console.log("Created 4096x2304 header:", headerOut, `(${sizeMB} MB)`);

  console.log("\nUpload to Play Console:");
  console.log("  Header image: assets/developer-header-4096x2304.jpg");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
