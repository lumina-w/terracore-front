import sharp from 'sharp';

const source = 'public/logo.png';

await sharp(source)
  .resize(512, 512)
  .png()
  .toFile('public/icon-512.png');

await sharp(source)
  .resize(192, 192)
  .png()
  .toFile('public/icon-192.png');

await sharp(source)
  .resize(180, 180)
  .png()
  .toFile('public/apple-touch-icon.png');

await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: { r: 255, g: 255, b: 255, alpha: 1 }
  }
})
.composite([{
  input: await sharp(source)
    .resize(410, 410)
    .png()
    .toBuffer(),
  gravity: 'centre'
}])
.png()
.toFile('public/icon-maskable-512.png');

console.log('✅ Iconos generados correctamente');
