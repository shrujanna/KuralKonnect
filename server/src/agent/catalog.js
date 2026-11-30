// Products an owner adds. The matcher needs a few extra words for each, taken from its name.
import { randomBytes } from 'node:crypto';
import { CATEGORY_WORDS, COLOUR_WORDS, PRODUCTS } from '../state/seed.js';
import { norm } from './matcher.js';
import { fail } from '../state/shops.js';

export const CATEGORIES = Object.keys(CATEGORY_WORDS);
export const MAX_PRODUCTS = 60;
export const MAX_LOCALITIES = 30;

const SWATCH = { grey: '#9ca3af', beige: '#d6c7a1', blue: '#3b6bb5', brown: '#7b4a2d', white: '#f3f4f6', walnut: '#5b4636', teak: '#b07a3c', sheesham: '#6d3e24', black: '#1f2937', green: '#4d7c4a', red: '#b4443c' };

const text = (v, max) => String(v ?? '').replace(/[<>{}\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function productFields(input) {
  const name = text(input.name, 60);
  const category = String(input.category || '');
  const price = Math.round(Number(input.price));
  const stock = Math.round(Number(input.stock));
  if (name.length < 3) throw fail(400, 'Enter a product name.');
  if (!CATEGORIES.includes(category)) throw fail(400, `Choose a category: ${CATEGORIES.join(', ')}.`);
  if (!Number.isFinite(price) || price < 1 || price > 10_000_000) throw fail(400, 'Enter a price in rupees.');
  if (input.stock === '' || !Number.isFinite(stock) || stock < 0 || stock > 10000) throw fail(400, 'Enter how many are in stock.');
  return { name, category, price, stock, colour: text(input.colour, 20).toLowerCase(), size: text(input.size, 80) || 'ask the shop', material: text(input.material, 80) || 'ask the shop' };
}

/** Words that tell this product apart from others in its category. */
export function synonymsFor({ name, category, colour }) {
  const generic = new Set([...(CATEGORY_WORDS[category] || []), ...(COLOUR_WORDS[colour] || []), colour].map(norm));
  const words = norm(name).split(' ').filter((w) => w.length > 2 && !generic.has(w));
  const counted = norm(name).match(/\d+ (seater|door)/g) || [];
  return [...new Set([norm(name), ...counted, ...words])];
}

export function makeProduct(input, products) {
  const f = productFields(input);
  if (products.some((p) => p.name.toLowerCase() === f.name.toLowerCase())) throw fail(409, 'A product with this name is already listed.');
  return { id: `p-${randomBytes(5).toString('hex')}`, ...f, reserved: 0, synonyms: synonymsFor(f), photo: SWATCH[f.colour] || '#a8957e' };
}

/** The demo shop's furniture, so a new owner can try the agent straight away. */
export function sampleProducts(products) {
  const names = new Set(products.map((p) => p.name.toLowerCase()));
  return PRODUCTS.filter((p) => !names.has(p.name.toLowerCase())).map((p) => ({ ...p, synonyms: [...p.synonyms] }));
}
