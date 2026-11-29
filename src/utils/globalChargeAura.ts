import type {
  SpineBlendModeName,
  SpineCommandEffectRef,
  SpineSkeleton,
} from '../types/sprite';

export const GLOBAL_CHARGE_SPINE_ID = 'charge';
export const GLOBAL_CHARGE_ANIM_NAME = 'charge';
export const GLOBAL_CHARGE_LABEL = 'Aura Global de Charge (Chakra)';
export const GLOBAL_CHARGE_ATLAS_REL_PATH = 'acervo/asset/spine/charge.atlas';
export const GLOBAL_CHARGE_SKELETON_REL_PATH = 'acervo/asset/spine/charge.json';
export const GLOBAL_CHARGE_TEXTURE_REL_PATH = 'acervo/asset/spine/charge.png';

export const GLOBAL_CHARGE_ATLAS_TEXT = `
charge.png
size: 2048,512
format: RGBA8888
filter: Linear,Linear
repeat: none
images/tx_00
  rotate: false
  xy: 2, 256
  size: 340, 247
  orig: 380, 350
  offset: 29, 10
  index: -1
images/tx_20
  rotate: false
  xy: 2, 256
  size: 340, 247
  orig: 380, 350
  offset: 29, 10
  index: -1
images/tx_02
  rotate: false
  xy: 2, 2
  size: 294, 252
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_22
  rotate: false
  xy: 2, 2
  size: 294, 252
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_04
  rotate: false
  xy: 686, 3
  size: 246, 218
  orig: 380, 350
  offset: 74, 30
  index: -1
images/tx_24
  rotate: false
  xy: 686, 3
  size: 246, 218
  orig: 380, 350
  offset: 74, 30
  index: -1
images/tx_06
  rotate: false
  xy: 1246, 17
  size: 246, 233
  orig: 380, 350
  offset: 74, 30
  index: -1
images/tx_26
  rotate: false
  xy: 1246, 17
  size: 246, 233
  orig: 380, 350
  offset: 74, 30
  index: -1
images/tx_08
  rotate: false
  xy: 686, 223
  size: 294, 280
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_28
  rotate: false
  xy: 686, 223
  size: 294, 280
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_10
  rotate: false
  xy: 344, 211
  size: 340, 292
  orig: 380, 350
  offset: 29, 10
  index: -1
images/tx_30
  rotate: false
  xy: 344, 211
  size: 340, 292
  orig: 380, 350
  offset: 29, 10
  index: -1
images/tx_12
  rotate: false
  xy: 982, 255
  size: 294, 248
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_32
  rotate: false
  xy: 982, 255
  size: 294, 248
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_14
  rotate: true
  xy: 1574, 244
  size: 259, 250
  orig: 380, 350
  offset: 61, 30
  index: -1
images/tx_34
  rotate: true
  xy: 1574, 244
  size: 259, 250
  orig: 380, 350
  offset: 61, 30
  index: -1
images/tx_16
  rotate: false
  xy: 982, 4
  size: 262, 249
  orig: 380, 350
  offset: 58, 30
  index: -1
images/tx_36
  rotate: false
  xy: 982, 4
  size: 262, 249
  orig: 380, 350
  offset: 58, 30
  index: -1
images/tx_18
  rotate: false
  xy: 1278, 252
  size: 294, 251
  orig: 380, 350
  offset: 51, 20
  index: -1
images/tx_38
  rotate: false
  xy: 1278, 252
  size: 294, 251
  orig: 380, 350
  offset: 51, 20
  index: -1
`;

export const GLOBAL_CHARGE_SKELETON: SpineSkeleton = {
  skeleton: {
    hash: 'SrrPUWZt0SUJAyqFzfExO5JUsh0',
    spine: '3.8.99',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    fps: 30,
  },
  bones: [
    { name: 'root' },
    { name: 'tx', parent: 'root', rotation: 0.026473999 },
  ],
  slots: [
    {
      name: 'images/tx_00',
      bone: 'tx',
      blend: 'additive',
    },
  ],
  skins: [
    {
      name: 'default',
      attachments: {
        'images/tx_00': {
          'images/tx_00': { width: 380, height: 350 },
          'images/tx_02': { width: 380, height: 350 },
          'images/tx_04': { width: 380, height: 350 },
          'images/tx_06': { width: 380, height: 350 },
          'images/tx_08': { width: 380, height: 350 },
          'images/tx_10': { width: 380, height: 350 },
          'images/tx_12': { width: 380, height: 350 },
          'images/tx_14': { width: 380, height: 350 },
          'images/tx_16': { width: 380, height: 350 },
          'images/tx_18': { width: 380, height: 350 },
          'images/tx_20': { width: 380, height: 350 },
          'images/tx_22': { width: 380, height: 350 },
          'images/tx_24': { width: 380, height: 350 },
          'images/tx_26': { width: 380, height: 350 },
          'images/tx_28': { width: 380, height: 350 },
          'images/tx_30': { width: 380, height: 350 },
          'images/tx_32': { width: 380, height: 350 },
          'images/tx_34': { width: 380, height: 350 },
          'images/tx_36': { width: 380, height: 350 },
          'images/tx_38': { width: 380, height: 350 },
        },
      },
    },
  ],
  animations: {
    charge: {
      slots: {
        'images/tx_00': {
          attachment: [
            { name: 'images/tx_00' },
            { time: 0.06666667, name: 'images/tx_02' },
            { time: 0.13333334, name: 'images/tx_04' },
            { time: 0.2, name: 'images/tx_06' },
            { time: 0.26666668, name: 'images/tx_08' },
            { time: 0.33333334, name: 'images/tx_10' },
            { time: 0.4, name: 'images/tx_12' },
            { time: 0.46666667, name: 'images/tx_14' },
            { time: 0.53333336, name: 'images/tx_16' },
            { time: 0.6, name: 'images/tx_18' },
            { time: 0.6666667, name: 'images/tx_20' },
            { time: 0.73333335, name: 'images/tx_22' },
            { time: 0.8, name: 'images/tx_24' },
            { time: 0.8666667, name: 'images/tx_26' },
            { time: 0.93333334, name: 'images/tx_28' },
            { time: 1, name: 'images/tx_30' },
            { time: 1.0666667, name: 'images/tx_32' },
            { time: 1.1333333, name: 'images/tx_34' },
            { time: 1.2, name: 'images/tx_36' },
            { time: 1.2666667, name: 'images/tx_38' },
          ],
        },
      },
      bones: {
        tx: {
          translate: [{ x: 4.196292e-6, y: 95.99997 }],
          scale: [{ x: 0.9, y: 0.9 }],
        },
        root: {
          scale: [{ x: 0.9, y: 0.9 }],
        },
      },
    },
  },
};

export function cloneGlobalChargeSkeleton(): SpineSkeleton {
  return JSON.parse(JSON.stringify(GLOBAL_CHARGE_SKELETON)) as SpineSkeleton;
}

export function isGlobalChargeAtlasUrl(urlOrPath: string): boolean {
  const clean = urlOrPath.split('?')[0].replace(/\\/g, '/').toLowerCase();
  return (
    clean.endsWith('/acervo/asset/spine/charge.atlas') ||
    clean.endsWith('/acervo/asset/spine-no-estados/charge.atlas') ||
    clean === 'acervo/asset/spine/charge.atlas' ||
    clean === 'charge.atlas'
  );
}

export function isGlobalChargeSkeletonUrl(urlOrPath: string): boolean {
  const clean = urlOrPath.split('?')[0].replace(/\\/g, '/').toLowerCase();
  return (
    clean.endsWith('/acervo/asset/spine/charge.json') ||
    clean.endsWith('/acervo/asset/spine-no-estados/charge.json') ||
    clean === 'acervo/asset/spine/charge.json' ||
    clean === 'charge.json'
  );
}

export function buildGlobalChargeUrls(origin?: string): {
  atlasUrl: string;
  skeletonUrl: string;
} {
  const cleanOrigin = (origin || 'https://naruto.jotagame.com').replace(/\/+$/, '');
  return {
    atlasUrl: `${cleanOrigin}/${GLOBAL_CHARGE_ATLAS_REL_PATH}`,
    skeletonUrl: `${cleanOrigin}/${GLOBAL_CHARGE_SKELETON_REL_PATH}`,
  };
}

export function isChargeAnimationName(animName: string | null | undefined): boolean {
  if (!animName) return false;
  return /^charge\d*$/i.test(animName.trim());
}

export function findChargeAnimationNames(skeleton: SpineSkeleton | null | undefined): string[] {
  if (!skeleton?.animations) return [];
  return Object.keys(skeleton.animations).filter((name) => isChargeAnimationName(name));
}

export function hasNativeChargeEffect(
  effectRefs: SpineCommandEffectRef[],
  hasCompanionCharge = false
): boolean {
  if (hasCompanionCharge) return true;
  return effectRefs.some((ref) => {
    const idLow = ref.spineId.toLowerCase();
    const animLow = ref.animName.toLowerCase();
    if (idLow === GLOBAL_CHARGE_SPINE_ID) return false;
    return (
      isChargeAnimationName(animLow) ||
      /charge|xuli/i.test(idLow) ||
      (ref.isSelfOrScreen && ref.loop && ref.startTime <= 0.15)
    );
  });
}

export function shouldAttachGlobalChargeAura(
  animName: string | null | undefined,
  effectRefs: SpineCommandEffectRef[],
  hasCompanionCharge = false
): boolean {
  if (!isChargeAnimationName(animName)) return false;
  return !hasNativeChargeEffect(effectRefs, hasCompanionCharge);
}

export function createGlobalChargeEffectRef(startTime = 0): SpineCommandEffectRef {
  return {
    spineId: GLOBAL_CHARGE_SPINE_ID,
    animName: GLOBAL_CHARGE_ANIM_NAME,
    startTime,
    layer: 'front',
    isSelfOrScreen: true,
    loop: true,
    space: 'self',
    rawCommand: '{GLOBAL_AURA:spine="charge",action="charge",blend="additive",loop=true}',
  };
}

export interface GlobalChargeAuraManifestMeta {
  id: 'charge';
  label: string;
  sharedAsset: true;
  sourceSpine: 'acervo/asset/spine/charge';
  animation: 'charge';
  layer: 'front';
  space: 'self';
  blendMode: SpineBlendModeName;
  blendModes: SpineBlendModeName[];
  usesAdditive: true;
  loop: true;
  fps: number;
  durationMs: number;
  frameCount?: number;
  frameWidth?: number;
  frameHeight?: number;
  pivotPx?: { x: number; y: number };
  anchor?: { x: number; y: number };
  folder: string;
  atlasFile: string;
  skeletonFile: string;
  spritesheetFile: string;
  spritesheetMetaFile: string;
  godotFramesFile?: string;
  appliedToAnimations: string[];
  recommendedImportNote: string;
}

export function buildGlobalChargeManifestMeta(options: {
  folder: string;
  atlasFile: string;
  skeletonFile: string;
  spritesheetFile: string;
  spritesheetMetaFile: string;
  godotFramesFile?: string;
  appliedToAnimations: string[];
  fps?: number;
  durationMs?: number;
  frameCount?: number;
  frameWidth?: number;
  frameHeight?: number;
  pivotPx?: { x: number; y: number };
  anchor?: { x: number; y: number };
}): GlobalChargeAuraManifestMeta {
  return {
    id: GLOBAL_CHARGE_SPINE_ID,
    label: GLOBAL_CHARGE_LABEL,
    sharedAsset: true,
    sourceSpine: 'acervo/asset/spine/charge',
    animation: GLOBAL_CHARGE_ANIM_NAME,
    layer: 'front',
    space: 'self',
    blendMode: 'additive',
    blendModes: ['additive'],
    usesAdditive: true,
    loop: true,
    fps: options.fps ?? 30,
    durationMs: options.durationMs ?? 1300,
    frameCount: options.frameCount,
    frameWidth: options.frameWidth,
    frameHeight: options.frameHeight,
    pivotPx: options.pivotPx,
    anchor: options.anchor,
    folder: options.folder,
    atlasFile: options.atlasFile,
    skeletonFile: options.skeletonFile,
    spritesheetFile: options.spritesheetFile,
    spritesheetMetaFile: options.spritesheetMetaFile,
    ...(options.godotFramesFile ? { godotFramesFile: options.godotFramesFile } : {}),
    appliedToAnimations: options.appliedToAnimations,
    recommendedImportNote:
      'Efeito global compartilhado de carregamento de chakra. Aplique na camada frontal (layer="front"), ancorado no pivô do chão do personagem (space="self"), em loop com blend additive.',
  };
}
