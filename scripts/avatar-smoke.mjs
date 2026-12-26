// Headless smoke tests for the pre-spawn profile, costume picker, Qx3 tracker and avatar models.
import * as THREE from 'three';
import { COSTUMES, DEFAULT_COSTUME_ID, getCostume, cycleCostume, isCostumeId } from '../src/costumes.js';
import {
  PROFILE_STORAGE_KEY,
  validateUsername,
  defaultProfile,
  sanitizeProfile,
  loadProfile,
  saveProfile,
  clearStoredProfile,
  isSignedIn,
} from '../src/profile.js';
import { CostumeViewTracker, Q_PRESSES_TO_VIEW, Q_PRESS_WINDOW_MS } from '../src/costumeView.js';
import { createAvatarModel, disposeAvatarModel, PlayerAvatar } from '../src/avatar.js';
import { AvatarPreview } from '../src/avatarPreview.js';

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

// --- Profiles and usernames -------------------------------------------------
check('username validation rejects empty and too-short names', !validateUsername('').ok && !validateUsername(' a ').ok);
check('username validation rejects overly long names', !validateUsername('a'.repeat(17)).ok && validateUsername('a'.repeat(16)).ok);
check('username validation rejects punctuation', !validateUsername('bad<script>').ok && !validateUsername('@name').ok);
const cleaned = validateUsername('  Builder   Fox_7  ');
check('username validation trims and collapses spaces', cleaned.ok && cleaned.value === 'Builder Fox_7');
check('profile storage key is versioned', PROFILE_STORAGE_KEY === 'mcw.profile.v1');

const storage = memStorage();
const blank = loadProfile(storage);
check('new profile starts signed out with default costume', !isSignedIn(blank) && blank.costume === DEFAULT_COSTUME_ID);
const saved = saveProfile(storage, { username: 'BuilderFox', costume: 'wizard' });
check('saveProfile stores username and costume', saved.username === 'BuilderFox' && saved.costume === 'wizard' && isSignedIn(saved));
const reloaded = loadProfile(storage);
check('loadProfile round-trips saved profile', reloaded.username === 'BuilderFox' && reloaded.costume === 'wizard' && isSignedIn(reloaded));
const badCostume = sanitizeProfile({ username: 'BuilderFox', costume: 'unknown-xyz' });
check('unknown costume falls back to default', badCostume.costume === DEFAULT_COSTUME_ID);
const badName = sanitizeProfile({ username: 'x', costume: 'wizard' });
check('invalid stored username is treated as signed out', badName.username === '' && !isSignedIn(badName));
let brokenStorage = false;
try {
  loadProfile({ getItem() { throw new Error('denied'); } });
  saveProfile({ setItem() { throw new Error('denied'); } }, { username: 'BuilderFox', costume: 'knight' });
  clearStoredProfile({ removeItem() { throw new Error('denied'); } });
} catch {
  brokenStorage = true;
}
check('blocked localStorage is handled safely', !brokenStorage && isSignedIn(defaultProfile()) === false);
clearStoredProfile(storage);
check('clearStoredProfile signs the profile out', loadProfile(storage).username === '' && loadProfile(storage).costume === DEFAULT_COSTUME_ID);

// --- Costume catalog --------------------------------------------------------
check('costume catalog has four distinct costumes', COSTUMES.length === 4 && new Set(COSTUMES.map((c) => c.id)).size === 4);
check('all costume ids validate and unknown ids fall back to explorer', COSTUMES.every((c) => isCostumeId(c.id)) && getCostume('missing').id === 'explorer');
check('cycleCostume moves forward and wraps', cycleCostume('explorer', 1) === 'knight' && cycleCostume('builder', 1) === 'explorer');
check('cycleCostume moves backward and wraps', cycleCostume('explorer', -1) === 'builder');
check('palettes define all rendering colors', COSTUMES.every((c) => {
  const p = c.palette;
  return ['skin', 'hair', 'shirt', 'shirtDark', 'sleeves', 'pants', 'boots', 'accent', 'cape'].every((k) => Number.isInteger(p[k]));
}));

// --- Q x3 Costume View tracker ---------------------------------------------
const tracker = new CostumeViewTracker();
check('tracker reports Qx3 requirement', Q_PRESSES_TO_VIEW === 3 && Q_PRESS_WINDOW_MS > 0);
let now = 1000;
const p1 = tracker.press(now);
check('first Q press counts without entering', p1.action === 'count' && p1.presses === 1 && p1.remaining === 2 && !tracker.active);
now += 300;
const p2 = tracker.press(now);
check('second Q press counts without entering', p2.action === 'count' && p2.presses === 2 && p2.remaining === 1 && !tracker.active);
now += 300;
const p3 = tracker.press(now);
check('third quick Q press enters Costume View and resets count', p3.action === 'enter' && tracker.active && tracker.count === 0);
const p4 = tracker.press(now + 100);
check('one Q press while active exits Costume View', p4.action === 'exit' && !tracker.active);

now = 5000;
tracker.press(now);
now += Q_PRESS_WINDOW_MS + 50;
tracker.expire(now);
check('slow presses expire and do not enter view', tracker.count === 0 && !tracker.active);
tracker.press(60000 + 0);
tracker.cancelPending();
tracker.press(60000 + 10);
const afterCancel = tracker.press(60000 + 20);
check('cancelPending resets the combo', tracker.active === false && afterCancel.presses === 2);
const closeCleared = (() => {
  tracker.press(70000);
  tracker.press(70010);
  tracker.press(70020);
  const was = tracker.close();
  return was === true && !tracker.active && tracker.count === 0;
})();
check('close clears active view and pending count', closeCleared);

// --- Avatar models ----------------------------------------------------------
const models = COSTUMES.map((c) => createAvatarModel(c.id));
check('every costume builds a voxel avatar with accessories', models.every((m) => {
  let meshes = 0;
  m.traverse((o) => { if (o.isMesh) meshes++; });
  return meshes >= 18 && m.userData.costumeId && m.userData.rig && m.userData.legL && m.userData.armR;
}));
const heights = COSTUMES.map((c, i) => {
  const box = new THREE.Box3().setFromObject(models[i]);
  return box.max.y - box.min.y;
});
check('avatar heights include feet-to-head proportions', heights.every((h) => h > 1.7 && h < 2.8));
const meshesByCostume = models.map((m) => {
  let n = 0;
  m.traverse((o) => { if (o.isMesh) n++; });
  return n;
});
check('accessories produce distinct silhouettes per costume', new Set(meshesByCostume).size >= 3, JSON.stringify(meshesByCostume));

let disposed = false;
try {
  for (const m of models) disposeAvatarModel(m);
  disposed = true;
} catch {
  disposed = false;
}
check('disposeAvatarModel releases materials without errors', disposed);

class FakeScene {
  constructor() { this.children = []; }
  add(obj) { this.children.push(obj); }
  remove(obj) { this.children = this.children.filter((c) => c !== obj); }
}
const fakeScene = new FakeScene();
const avatar = new PlayerAvatar(fakeScene);
avatar.setCostume('explorer');
check('PlayerAvatar adds its model to the scene and hides by default', fakeScene.children.includes(avatar.root) && avatar.root.visible === false);
avatar.setVisible(true);
let legsSwung = false;
avatar.update(0.1, { position: new THREE.Vector3(2, 3, 4), yaw: 0.5, velocity: new THREE.Vector3(3, 0, 0), flying: false, inWater: false });
legsSwung = Math.abs(avatar.root.userData.legL.rotation.x) > 0.01;
avatar.update(0.1, { position: new THREE.Vector3(2, 3, 4), yaw: 0.5, velocity: new THREE.Vector3(0, 0, 0), flying: false, inWater: false });
check('PlayerAvatar follows the player and swings legs while walking', avatar.root.position.x === 2 && avatar.root.rotation.y === 0.5 && legsSwung && avatar.root.userData.legL.rotation.x === 0);
avatar.setCostume('builder');
check('PlayerAvatar swaps costumes and replaces the old mesh', avatar.costumeId === 'builder' && fakeScene.children.length === 1 && avatar.root.userData.costumeId === 'builder');

// Preview degrades gracefully without WebGL context.
const preview = new AvatarPreview({ getBoundingClientRect: () => ({ width: 240, height: 240 }) });
let previewOk = true;
try {
  preview.setCostume('wizard');
  preview.resize();
  preview.render(0);
} catch {
  previewOk = false;
}
check('AvatarPreview safely no-ops when WebGL is unavailable', preview.ok === false && previewOk);

if (failures > 0) {
  console.error(`\n${failures} avatar/profile check(s) failed.`);
  process.exit(1);
}
console.log('\nAll avatar/profile checks passed.');
