import sharp from 'sharp';
const mark = await sharp('web/assets/cove.svg', { density: 1440 }).resize(734).png().toBuffer();
const base = Buffer.from(
  '<svg viewBox="0 0 1024 1024" width="1024" height="1024" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="sea" x2="0.25" y2="1"><stop stop-color="#284453"/><stop offset=".58" stop-color="#0d2532"/><stop offset="1" stop-color="#07151f"/></linearGradient></defs><path fill="url(#sea)" d="M0 0h1024v1024H0Z"/></svg>'
);
await sharp(base)
  .composite([{ input: mark, left: 145, top: 135 }])
  .removeAlpha()
  .png()
  .toFile('icon.png');
