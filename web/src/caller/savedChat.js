// Remembers this browser's chat with each shop, so opening the shop again continues it.
const key = (shop) => `kk-chat-${shop}`;
export const savedChat = (shop) => { try { return localStorage.getItem(key(shop)); } catch { return null; } };
export const saveChat = (shop, id) => { try { localStorage.setItem(key(shop), id); } catch { /* private window */ } };
