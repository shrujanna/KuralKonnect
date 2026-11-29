// Images sent over WhatsApp: product pictures (real photo if present, else a labelled placeholder) and a sample QR.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import { store } from '../state/store.js';

const PHOTO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/products');

// 5x7 bitmap font, just enough for product names and prices.
const FONT = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
  D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
  J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100',
  '-': '00000000000000011111000000000000000', ',': '00000000000000000000001100010001000', '.': '00000000000000000000000000110001100',
  ' ': '0'.repeat(35),
};

function drawText(png, text, y, scale, [r, g, b]) {
  const s = text.toUpperCase();
  let x = Math.max(8, Math.round((png.width - s.length * 6 * scale) / 2));
  for (const ch of s) {
    const bits = FONT[ch] || FONT[' '];
    for (let i = 0; i < 35; i++) {
      if (bits[i] !== '1') continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = x + (i % 5) * scale + dx, py = y + Math.floor(i / 5) * scale + dy;
          if (px >= png.width || py >= png.height) continue;
          const o = (py * png.width + px) * 4;
          png.data[o] = r; png.data[o + 1] = g; png.data[o + 2] = b; png.data[o + 3] = 255;
        }
      }
    }
    x += 6 * scale;
  }
}

export function placeholderPng(product) {
  const png = new PNG({ width: 640, height: 480 });
  const hex = /^#[0-9a-f]{6}$/i.test(product.photo) ? product.photo : '#888888';
  const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const o = (y * png.width + x) * 4;
      const band = y > 300;
      for (let k = 0; k < 3; k++) png.data[o + k] = band ? 255 : base[k];
      png.data[o + 3] = 255;
    }
  }
  drawText(png, 'Sample image', 140, 4, [255, 255, 255]);
  drawText(png, product.name, 340, 4, [17, 24, 39]);
  drawText(png, `Rs ${product.price.toLocaleString('en-IN')}`, 400, 5, [17, 24, 39]);
  return PNG.sync.write(png);
}

/** Deliberately plain text, not a upi:// link, so nobody can pay by scanning the demo QR. */
export const sampleQrText = (orderId) => `SAMPLE ONLY. NOT A PAYMENT QR. Sharma Furniture demo order ${orderId}.`;

export const productImagePath = (id) => `/media/product/${id}.png`;
export const qrImagePath = (orderId) => `/media/qr/${orderId}.png`;

/** The only routes that are safe to expose through a public tunnel. */
export function mediaRouter() {
  const r = express.Router();
  r.get('/media/product/:file', (req, res) => {
    const product = store.product(req.params.file.replace(/\.png$/, ''));
    if (!product) return res.sendStatus(404);
    for (const ext of ['png', 'jpg', 'jpeg']) {
      const photo = path.join(PHOTO_DIR, `${product.id}.${ext}`);
      if (fs.existsSync(photo)) return res.sendFile(photo);
    }
    return res.type('png').send(placeholderPng(product));
  });
  r.get('/media/qr/:file', async (req, res) => {
    const order = store.orders.find((o) => `${o.id}.png` === req.params.file);
    if (!order) return res.sendStatus(404);
    return res.type('png').send(await QRCode.toBuffer(sampleQrText(order.id), { width: 480, margin: 3 }));
  });
  return r;
}
