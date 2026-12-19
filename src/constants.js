// Shared world constants.

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 48;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

export const WATER_LEVEL = 16;
export const SEED = 20260214;

export const RENDER_RADIUS = 5; // chunk radius that gets a mesh
export const DATA_RADIUS = RENDER_RADIUS + 1; // radius whose block data is generated

export const chunkKey = (cx, cz) => cx + ',' + cz;
