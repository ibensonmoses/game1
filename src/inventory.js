// Inventory and 2x2 crafting logic (DOM-free, unit-testable).
//
// Block pickups are stored as stacks whose item id is the block id itself.
// Item-only ids live above the block range.

import { BLOCK, BLOCK_DEFS } from './blocks.js';

export const MAX_STACK = 64;
export const HOTBAR_SIZE = 9;
export const STORAGE_SIZE = 27;
export const INVENTORY_SIZE = HOTBAR_SIZE + STORAGE_SIZE;
export const CRAFT_GRID_SIZE = 4;

export const ITEM = {
  STICK: 100,
};

const EXTRA_ITEMS = {
  [ITEM.STICK]: { name: 'Sticks', block: null },
};

export function itemDef(id) {
  if (id === null || id === undefined) return null;
  if (EXTRA_ITEMS[id]) return { id, maxStack: MAX_STACK, ...EXTRA_ITEMS[id] };
  const block = BLOCK_DEFS[id];
  if (!block) return null;
  return { id, name: block.name, block: id, tile: block.side, maxStack: MAX_STACK };
}

export function itemIdForBlock(blockId) {
  if (blockId === BLOCK.AIR || blockId === BLOCK.BEDROCK) return null;
  return BLOCK_DEFS[blockId] ? blockId : null;
}

// Shapeless 2x2 recipes: a gridded selection matches when the total counts
// on the grid equal the recipe inputs exactly.
export const RECIPES = [
  {
    id: 'planks',
    label: '1 Wood Log → 4 Planks',
    inputs: { [BLOCK.LOG]: 1 },
    output: { id: BLOCK.PLANKS, count: 4 },
  },
  {
    id: 'crafting_table',
    label: '4 Planks → 1 Crafting Table',
    inputs: { [BLOCK.PLANKS]: 4 },
    output: { id: BLOCK.CRAFTING_TABLE, count: 1 },
  },
  {
    id: 'sticks',
    label: '2 Planks → 4 Sticks',
    inputs: { [BLOCK.PLANKS]: 2 },
    output: { id: ITEM.STICK, count: 4 },
  },
];

export function gridCounts(grid) {
  const counts = new Map();
  for (const stack of grid) {
    if (!stack || stack.count <= 0) continue;
    counts.set(stack.id, (counts.get(stack.id) || 0) + stack.count);
  }
  return counts;
}

export function matchRecipe(grid) {
  const counts = gridCounts(grid);
  if (counts.size === 0) return null;
  // Exact totals win first; otherwise allow surplus in the grid slot (the
  // recipe consumes only what it needs and leaves the rest behind).
  for (const exact of [true, false]) {
    for (const recipe of RECIPES) {
      const keys = Object.keys(recipe.inputs);
      if (keys.length !== counts.size) continue;
      let ok = true;
      for (const key of keys) {
        const have = counts.get(Number(key)) || 0;
        const want = recipe.inputs[key];
        if (exact ? have !== want : have < want) {
          ok = false;
          break;
        }
      }
      if (ok) return recipe;
    }
  }
  return null;
}

export function gridOutput(grid) {
  const recipe = matchRecipe(grid);
  return recipe ? { id: recipe.output.id, count: recipe.output.count } : null;
}

function consumeRecipeInputs(grid, recipe) {
  const need = new Map(Object.entries(recipe.inputs).map(([id, count]) => [Number(id), count]));
  for (let i = 0; i < grid.length; i++) {
    const stack = grid[i];
    if (!stack) continue;
    const remaining = need.get(stack.id) || 0;
    if (remaining <= 0) continue;
    const take = Math.min(remaining, stack.count);
    stack.count -= take;
    need.set(stack.id, remaining - take);
    if (stack.count <= 0) grid[i] = null;
  }
}

// Clicks the crafting output slot: consumes recipe inputs and merges the
// output into the held cursor stack (or picks it up fresh).
export function craftOutput(inventory, cursor = null) {
  const recipe = matchRecipe(inventory.craft);
  if (!recipe) return cursor;
  const out = recipe.output;
  const def = itemDef(out.id);
  if (!def) return cursor;
  if (cursor && cursor.id !== out.id) return cursor;
  const held = cursor ? cursor.count : 0;
  if (held + out.count > def.maxStack) return cursor;
  consumeRecipeInputs(inventory.craft, recipe);
  return { id: out.id, count: held + out.count };
}

// Handles a left/right click on a stack slot (hotbar, storage or craft grid).
// Returns the updated slot content and cursor stack without mutating inputs.
export function applySlotClick(slot, cursor, rightClick = false) {
  let s = slot && slot.count > 0 ? { id: slot.id, count: slot.count } : null;
  let c = cursor && cursor.count > 0 ? { id: cursor.id, count: cursor.count } : null;
  const maxOf = (stack) => itemDef(stack.id)?.maxStack ?? MAX_STACK;

  if (!rightClick) {
    if (!c) {
      if (s) {
        c = s;
        s = null;
      }
    } else if (!s) {
      s = c;
      c = null;
    } else if (s.id === c.id) {
      const room = maxOf(s) - s.count;
      const move = Math.min(c.count, Math.max(0, room));
      if (move > 0) {
        s.count += move;
        c.count -= move;
        if (c.count <= 0) c = null;
      }
    } else {
      const tmp = s;
      s = c;
      c = tmp;
    }
  } else if (!c) {
    if (s) {
      const take = Math.ceil(s.count / 2);
      c = { id: s.id, count: take };
      s.count -= take;
      if (s.count <= 0) s = null;
    }
  } else if (!s) {
    s = { id: c.id, count: 1 };
    c.count -= 1;
    if (c.count <= 0) c = null;
  } else if (s.id === c.id && s.count < maxOf(s)) {
    s.count += 1;
    c.count -= 1;
    if (c.count <= 0) c = null;
  }

  return { slot: s, cursor: c };
}

// Returns anything held on the cursor or left in the craft grid to storage.
// Returns the number of items that did not fit (caller can warn the player).
export function returnLooseItems(inventory, cursor = null) {
  let leftover = 0;
  for (let i = 0; i < inventory.craft.length; i++) {
    const stack = inventory.craft[i];
    if (!stack) continue;
    leftover += inventory.add(stack.id, stack.count);
    inventory.craft[i] = null;
  }
  if (cursor) leftover += inventory.add(cursor.id, cursor.count);
  return leftover;
}

export class Inventory {
  constructor() {
    // slots[0..8] = hotbar, slots[9..35] = 27-slot storage
    this.slots = new Array(INVENTORY_SIZE).fill(null);
    this.craft = new Array(CRAFT_GRID_SIZE).fill(null);
  }

  get hotbar() {
    return this.slots.slice(0, HOTBAR_SIZE);
  }

  get storage() {
    return this.slots.slice(HOTBAR_SIZE);
  }

  capacityFor(id) {
    const def = itemDef(id);
    if (!def) return 0;
    let room = 0;
    for (const stack of this.slots) {
      if (!stack) room += def.maxStack;
      else if (stack.id === id) room += Math.max(0, def.maxStack - stack.count);
    }
    return room;
  }

  canAdd(id, count = 1) {
    if (!itemDef(id) || count <= 0) return false;
    return this.capacityFor(id) >= count;
  }

  // Adds items to existing stacks first, then empty slots (hotbar before storage).
  // Returns how many items did not fit.
  add(id, count = 1) {
    const def = itemDef(id);
    if (!def || count <= 0) return count;
    let left = count;
    for (const stack of this.slots) {
      if (left <= 0) break;
      if (!stack || stack.id !== id) continue;
      const move = Math.min(left, def.maxStack - stack.count);
      if (move > 0) {
        stack.count += move;
        left -= move;
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (this.slots[i]) continue;
      const move = Math.min(left, def.maxStack);
      this.slots[i] = { id, count: move };
      left -= move;
    }
    return left;
  }

  countOf(id) {
    let total = 0;
    for (const stack of this.slots) {
      if (stack && stack.id === id) total += stack.count;
    }
    return total;
  }

  // Removes up to `count` items from one slot. Returns the removed stack or null.
  takeSlot(index, count = 1) {
    const stack = this.slots[index];
    if (!stack || count <= 0) return null;
    const take = Math.min(count, stack.count);
    const removed = { id: stack.id, count: take };
    stack.count -= take;
    if (stack.count <= 0) this.slots[index] = null;
    return removed;
  }
}
