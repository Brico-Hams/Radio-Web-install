#!/usr/bin/env node
"use strict";
// Renders branding/bricohams_mark.svg unchanged at several sizes and packs the PNGs into branding/bricohams.ico.
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const SIZES = [16, 32, 48, 64, 128, 256];

async function main() {
  const svg = fs.readFileSync(path.join(__dirname, "..", "branding", "bricohams_mark.svg"));
  const images = [];
  for (const size of SIZES) {
    images.push(await sharp(svg, { density: 384 }).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  }
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((png, index) => {
    const size = SIZES[index], at = 6 + 16 * index;
    header[at] = size === 256 ? 0 : size; header[at + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8); header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  const out = path.join(__dirname, "..", "branding", "bricohams.ico");
  fs.writeFileSync(out, Buffer.concat([header, ...images]));
  console.log(`${out}: ${offset} bytes, sizes ${SIZES.join(",")}`);
}

main().catch(error => { console.error(error); process.exit(1); });
