// Instanced sets make their meshes on first use, somewhere along the ride, and the shader is then built in the middle of a frame.
// They leave a note here; before the shaders are compiled behind the loading screen each gets an empty mesh.
const list = [];
export const primeLater = (fn) => { list.push(fn); };
export function primeAll() { for (const fn of list.splice(0)) { const m = fn(); if (m) { m.count = 0; m.visible = false; } } }
