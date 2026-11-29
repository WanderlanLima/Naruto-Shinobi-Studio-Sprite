export interface GodotAnimationFrameRect {
  pagePath: string;
  x: number;
  y: number;
  w: number;
  h: number;
  duration?: number;
}

export interface GodotAnimationEntry {
  name: string;
  fps: number;
  loop: boolean;
  frames: GodotAnimationFrameRect[];
}

export function isLoopingGodotAnimation(animName: string): boolean {
  const low = animName.trim().toLowerCase();
  return /^(idle|run|move|walk|charge\d*|win|victory|stand|loop|dead|dizzy)$/i.test(low);
}

function escapeGdString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sanitizeGdSubId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '_') || 'item';
}

export function buildGodotAdditiveMaterialTres(): string {
  return `[gd_resource type="CanvasItemMaterial" format=3]

[resource]
blend_mode = 1
`;
}

export function buildGodotMultiplyMaterialTres(): string {
  return `[gd_resource type="CanvasItemMaterial" format=3]

[resource]
blend_mode = 3
`;
}

export function buildGodotSpriteFramesTres(animations: GodotAnimationEntry[]): string {
  const validAnims = animations.filter((a) => a.frames.length > 0);
  if (validAnims.length === 0) {
    return `[gd_resource type="SpriteFrames" format=3]

[resource]
animations = []
`;
  }

  const extIdByPage = new Map<string, string>();
  const extLines: string[] = [];
  let extCounter = 1;

  for (const anim of validAnims) {
    for (const f of anim.frames) {
      if (!extIdByPage.has(f.pagePath)) {
        const id = `${extCounter}_tex`;
        extCounter += 1;
        extIdByPage.set(f.pagePath, id);
        extLines.push(
          `[ext_resource type="Texture2D" path="${escapeGdString(f.pagePath)}" id="${id}"]`
        );
      }
    }
  }

  const subLines: string[] = [];
  const animBlocks: string[] = [];
  const usedSubIds = new Set<string>();
  let subCount = 0;

  for (const anim of validAnims) {
    const frameEntries: string[] = [];
    const baseAnimId = sanitizeGdSubId(anim.name);

    for (let i = 0; i < anim.frames.length; i += 1) {
      const f = anim.frames[i];
      const extId = extIdByPage.get(f.pagePath) || '1_tex';
      let subId = `AtlasTexture_${baseAnimId}_${i}`;
      if (usedSubIds.has(subId)) {
        subId = `AtlasTexture_${baseAnimId}_${i}_${subCount}`;
      }
      usedSubIds.add(subId);
      subCount += 1;

      subLines.push(
        `[sub_resource type="AtlasTexture" id="${subId}"]`,
        `atlas = ExtResource("${extId}")`,
        `region = Rect2(${Math.round(f.x)}, ${Math.round(f.y)}, ${Math.max(1, Math.round(f.w))}, ${Math.max(1, Math.round(f.h))})`,
        ''
      );

      const durStr =
        typeof f.duration === 'number' && Number.isFinite(f.duration) && f.duration > 0
          ? f.duration.toFixed(2).replace(/\.00$/, '.0')
          : '1.0';
      frameEntries.push(`{\n"duration": ${durStr},\n"texture": SubResource("${subId}")\n}`);
    }

    const fpsNum = Number.isFinite(anim.fps) && anim.fps > 0 ? anim.fps : 30;
    const fpsStr = Number.isInteger(fpsNum) ? `${fpsNum}.0` : `${fpsNum}`;
    animBlocks.push(
      `{\n"frames": [${frameEntries.join(', ')}],\n"loop": ${anim.loop ? 'true' : 'false'},\n"name": &"${escapeGdString(anim.name)}",\n"speed": ${fpsStr}\n}`
    );
  }

  const loadSteps = 1 + extLines.length + subCount;

  return `[gd_resource type="SpriteFrames" load_steps=${loadSteps} format=3]

${extLines.join('\n')}

${subLines.join('\n')}[resource]
animations = [${animBlocks.join(', ')}]
`;
}

export interface GodotCharacterSceneOptions {
  nodeName: string;
  characterId: string;
  framesTresPath: string;
  scriptPath: string;
  additiveMaterialPath: string;
  instructionsJsonPath: string;
  globalChargeFramesPath?: string;
  defaultAnimation?: string;
  defaultOffsetPx?: { x: number; y: number };
}

export function buildGodotCharacterSceneTscn(opts: GodotCharacterSceneOptions): string {
  const safeNodeName = opts.nodeName.replace(/[^a-zA-Z0-9_]/g, '') || 'ShinobiCharacter';
  const defaultAnim = opts.defaultAnimation || 'idle';
  const ox = Math.round(-(opts.defaultOffsetPx?.x ?? 0));
  const oy = Math.round(-(opts.defaultOffsetPx?.y ?? 0));
  const globalChargeLine = opts.globalChargeFramesPath
    ? `global_charge_frames_path = "${escapeGdString(opts.globalChargeFramesPath)}"\n`
    : '';

  return `[gd_scene load_steps=4 format=3]

[ext_resource type="Script" path="${escapeGdString(opts.scriptPath)}" id="1_script"]
[ext_resource type="SpriteFrames" path="${escapeGdString(opts.framesTresPath)}" id="2_frames"]
[ext_resource type="Material" path="${escapeGdString(opts.additiveMaterialPath)}" id="3_addmat"]

[node name="${safeNodeName}" type="Node2D"]
script = ExtResource("1_script")
character_id = "${escapeGdString(opts.characterId)}"
instructions_path = "${escapeGdString(opts.instructionsJsonPath)}"
${globalChargeLine}additive_material = ExtResource("3_addmat")

[node name="AnimatedSprite2D" type="AnimatedSprite2D" parent="."]
centered = false
offset = Vector2(${ox}, ${oy})
sprite_frames = ExtResource("2_frames")
animation = &"${escapeGdString(defaultAnim)}"
autoplay = "${escapeGdString(defaultAnim)}"

[node name="GlobalChargeAura" type="AnimatedSprite2D" parent="."]
visible = false
centered = false
material = ExtResource("3_addmat")

[node name="AudioStreamPlayer" type="AudioStreamPlayer" parent="."]
`;
}

export function buildGodotPlayerScriptGd(): string {
  return `class_name ShinobiCharacterPlayer
extends Node2D

## Controlador universal Godot 4 para personagens exportados do Shinobi Sprite Ripper.
## Sincroniza automaticamente pivô de chão (offset), inversão de direção (facing),
## Aura Global de Charge (additive), eventos de hit/impacto e cutscenes de vídeo.

signal hit_triggered(hit_data: Dictionary)
signal video_requested(video_data: Dictionary)
signal audio_cue_triggered(sound_name: String)
signal animation_finished_shinobi(anim_name: String)

@export var character_id: String = ""
@export var instructions_path: String = ""
@export var global_charge_frames_path: String = ""
@export var additive_material: Material
@export var auto_global_charge_aura: bool = true

@export_range(-1, 1, 2) var facing: int = 1:
\tset(value):
\t\tfacing = -1 if value < 0 else 1
\t\t_apply_facing()

@onready var sprite: AnimatedSprite2D = $AnimatedSprite2D
@onready var charge_aura: AnimatedSprite2D = get_node_or_null("GlobalChargeAura")
@onready var sfx_player: AudioStreamPlayer = get_node_or_null("AudioStreamPlayer")

var instructions: Dictionary = {}
var _anims_map: Dictionary = {}
var _sheet_meta_cache: Dictionary = {}
var _instructions_dir: String = ""
var _last_emitted_frame: int = -1
var _current_anim: String = ""
var _triggered_event_keys: Dictionary = {}

func _ready() -> void:
\t_load_instructions()
\t_load_global_charge_aura()
\t_apply_facing()
\tif sprite:
\t\tsprite.frame_changed.connect(_on_frame_changed)
\t\tsprite.animation_finished.connect(_on_sprite_animation_finished)
\t\tvar initial_anim := String(sprite.animation)
\t\tif initial_anim.is_empty():
\t\t\tinitial_anim = "idle"
\t\tplay_shinobi(initial_anim, true)

func _resolve_relative_path(rel_or_res: String, base_override: String = "") -> String:
\tif rel_or_res.is_empty():
\t\treturn ""
\tif rel_or_res.begins_with("res://") or rel_or_res.begins_with("user://"):
\t\treturn rel_or_res
\tvar base_dir := base_override
\tif base_dir.is_empty():
\t\tif not scene_file_path.is_empty():
\t\t\tbase_dir = scene_file_path.get_base_dir()
\t\telif get_script() is Script:
\t\t\tbase_dir = (get_script() as Script).resource_path.get_base_dir()
\tif base_dir.is_empty():
\t\treturn rel_or_res
\treturn base_dir.path_join(rel_or_res).simplify_path()

func _load_instructions() -> void:
\tvar resolved := _resolve_relative_path(instructions_path)
\tif resolved.is_empty() or not FileAccess.file_exists(resolved):
\t\treturn
\t_instructions_dir = resolved.get_base_dir()
\tvar raw := FileAccess.get_file_as_string(resolved)
\tvar parsed: Variant = JSON.parse_string(raw)
\tif typeof(parsed) != TYPE_DICTIONARY:
\t\treturn
\tinstructions = parsed
\t_anims_map.clear()
\tif instructions.has("animations"):
\t\tvar anims_val: Variant = instructions["animations"]
\t\tif typeof(anims_val) == TYPE_DICTIONARY:
\t\t\t_anims_map = anims_val
\t\telif typeof(anims_val) == TYPE_ARRAY:
\t\t\tfor entry in anims_val:
\t\t\t\tif typeof(entry) == TYPE_DICTIONARY:
\t\t\t\t\tvar aname := String(entry.get("name", ""))
\t\t\t\t\tvar aslug := String(entry.get("slug", ""))
\t\t\t\t\tif not aname.is_empty():
\t\t\t\t\t\t_anims_map[aname] = entry
\t\t\t\t\tif not aslug.is_empty():
\t\t\t\t\t\t_anims_map[aslug] = entry
\telif instructions.has("anims") and typeof(instructions["anims"]) == TYPE_DICTIONARY:
\t\t_anims_map = instructions["anims"]

func _load_global_charge_aura() -> void:
\tif charge_aura == null:
\t\treturn
\tif additive_material != null:
\t\tcharge_aura.material = additive_material
\tvar resolved := _resolve_relative_path(global_charge_frames_path)
\tif resolved.is_empty() or not ResourceLoader.exists(resolved):
\t\treturn
\tvar res := ResourceLoader.load(resolved)
\tif res is SpriteFrames:
\t\tcharge_aura.sprite_frames = res
\t\tvar aura_meta: Dictionary = instructions.get("globalChargeAura", {})
\t\tvar fw := float(aura_meta.get("frameWidth", 380.0))
\t\tvar fh := float(aura_meta.get("frameHeight", 350.0))
\t\tvar pivot: Dictionary = aura_meta.get("pivotPx", {})
\t\tif pivot.has("x") and pivot.has("y"):
\t\t\tcharge_aura.offset = Vector2(-float(pivot["x"]), -float(pivot["y"]))
\t\telse:
\t\t\tvar anchor: Dictionary = aura_meta.get("anchor", {"x": 0.5, "y": 0.77})
\t\t\tcharge_aura.offset = Vector2(-fw * float(anchor.get("x", 0.5)), -fh * float(anchor.get("y", 0.77)))

func _apply_facing() -> void:
\tvar sx := -1.0 if facing < 0 else 1.0
\tif sprite:
\t\tsprite.scale.x = sx
\tif charge_aura:
\t\tcharge_aura.scale.x = sx

func get_available_animations() -> PackedStringArray:
\tif sprite and sprite.sprite_frames:
\t\treturn sprite.sprite_frames.get_animation_names()
\treturn PackedStringArray()

func get_animation_meta(anim_name: String) -> Dictionary:
\tif _anims_map.has(anim_name):
\t\treturn _anims_map[anim_name]
\tfor key in _anims_map.keys():
\t\tif String(key).to_lower() == anim_name.to_lower():
\t\t\treturn _anims_map[key]
\treturn {}

func _get_sheet_meta_for_anim(meta: Dictionary) -> Dictionary:
\tvar rel_meta := String(meta.get("spritesheetMetaFile", ""))
\tif rel_meta.is_empty():
\t\treturn {}
\tif _sheet_meta_cache.has(rel_meta):
\t\treturn _sheet_meta_cache[rel_meta]
\tvar resolved := _resolve_relative_path(rel_meta, _instructions_dir)
\tif resolved.is_empty() or not FileAccess.file_exists(resolved):
\t\t_sheet_meta_cache[rel_meta] = {}
\t\treturn {}
\tvar parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(resolved))
\tif typeof(parsed) == TYPE_DICTIONARY and parsed.has("meta") and typeof(parsed["meta"]) == TYPE_DICTIONARY:
\t\t_sheet_meta_cache[rel_meta] = parsed["meta"]
\t\treturn parsed["meta"]
\t_sheet_meta_cache[rel_meta] = {}
\treturn {}

func get_impact_reach_px(anim_name: String) -> float:
\tvar meta := get_animation_meta(anim_name)
\tvar metrics: Dictionary = meta.get("impactMetrics", {})
\treturn float(metrics.get("impactReachPx", meta.get("impactReachPx", 0.0)))

func play_shinobi(anim_name: String, force_restart: bool = false) -> void:
\tif sprite == null or sprite.sprite_frames == null:
\t\treturn
\tvar target := anim_name
\tif not sprite.sprite_frames.has_animation(target):
\t\tfor candidate in sprite.sprite_frames.get_animation_names():
\t\t\tif String(candidate).to_lower() == anim_name.to_lower():
\t\t\t\ttarget = String(candidate)
\t\t\t\tbreak
\tif not sprite.sprite_frames.has_animation(target):
\t\treturn

\t_current_anim = target
\t_last_emitted_frame = -1
\t_triggered_event_keys.clear()

\tvar meta := get_animation_meta(target)
\t_sync_pivot_offset(meta)
\t_sync_global_charge_aura(target, meta)

\tif force_restart and sprite.animation == StringName(target):
\t\tsprite.stop()
\tsprite.play(target)

func _sync_pivot_offset(meta: Dictionary) -> void:
\tif sprite == null:
\t\treturn
\tif meta.has("pivotPx") and typeof(meta["pivotPx"]) == TYPE_DICTIONARY:
\t\tvar p: Dictionary = meta["pivotPx"]
\t\tsprite.offset = Vector2(-float(p.get("x", 0.0)), -float(p.get("y", 0.0)))
\t\treturn
\tvar sheet_meta := _get_sheet_meta_for_anim(meta)
\tif not sheet_meta.is_empty():
\t\tvar anchor_sm: Dictionary = sheet_meta.get("anchor", {})
\t\tif anchor_sm.has("pivotPxX") and anchor_sm.has("pivotPxY"):
\t\t\tsprite.offset = Vector2(-float(anchor_sm["pivotPxX"]), -float(anchor_sm["pivotPxY"]))
\t\t\treturn
\t\tvar grid_sm: Dictionary = sheet_meta.get("grid", {})
\t\tvar cw := float(sheet_meta.get("cellWidth", grid_sm.get("cellWidth", 0.0)))
\t\tvar ch := float(sheet_meta.get("cellHeight", grid_sm.get("cellHeight", 0.0)))
\t\tif cw > 0.0 and ch > 0.0 and anchor_sm.has("x") and anchor_sm.has("y"):
\t\t\tsprite.offset = Vector2(-cw * float(anchor_sm["x"]), -ch * float(anchor_sm["y"]))
\t\t\treturn
\tvar fw := float(meta.get("frameWidth", 0.0))
\tvar fh := float(meta.get("frameHeight", 0.0))
\tvar anchor: Dictionary = meta.get("anchor", {})
\tif fw > 0.0 and fh > 0.0 and anchor.has("x") and anchor.has("y"):
\t\tsprite.offset = Vector2(-fw * float(anchor["x"]), -fh * float(anchor["y"]))

func _sync_global_charge_aura(anim_name: String, meta: Dictionary) -> void:
\tif charge_aura == null:
\t\treturn
\tvar is_charge := anim_name.to_lower().begins_with("charge")
\tvar should_show := auto_global_charge_aura and is_charge and charge_aura.sprite_frames != null
\t# Se a animação já foi renderizada com partículas/aura baked nos próprios frames, não duplica
\tif meta.get("globalChargeBakedInFrames", false):
\t\tshould_show = false
\tcharge_aura.visible = should_show
\tif should_show and charge_aura.sprite_frames.has_animation("charge"):
\t\tcharge_aura.play("charge")
\telif charge_aura.is_playing():
\t\tcharge_aura.stop()

func _on_frame_changed() -> void:
\tif sprite == null:
\t\treturn
\tvar frame_idx := sprite.frame
\tif frame_idx == _last_emitted_frame:
\t\treturn
\t_last_emitted_frame = frame_idx

\tvar meta := get_animation_meta(_current_anim)
\tvar default_fps := 30.0
\tif sprite.sprite_frames and sprite.sprite_frames.has_animation(_current_anim):
\t\tdefault_fps = float(sprite.sprite_frames.get_animation_speed(_current_anim))
\tvar fps := float(meta.get("fps", default_fps))
\tif fps <= 0.0:
\t\tfps = 30.0
\tvar current_ms := (float(frame_idx) / fps) * 1000.0
\tvar events_ms: Dictionary = meta.get("eventsMs", {})

\tfor i in range(events_ms.get("hits", []).size()):
\t\tvar key := "hit_%d" % i
\t\tif _triggered_event_keys.has(key):
\t\t\tcontinue
\t\tvar hit: Dictionary = events_ms["hits"][i]
\t\tif current_ms >= float(hit.get("timeMs", 0.0)):
\t\t\t_triggered_event_keys[key] = true
\t\t\thit_triggered.emit(hit)

\tfor i in range(events_ms.get("videos", []).size()):
\t\tvar key := "video_%d" % i
\t\tif _triggered_event_keys.has(key):
\t\t\tcontinue
\t\tvar vid: Dictionary = events_ms["videos"][i]
\t\tif current_ms >= float(vid.get("timeMs", 0.0)):
\t\t\t_triggered_event_keys[key] = true
\t\t\tvideo_requested.emit(vid)

\tfor i in range(events_ms.get("sounds", []).size()):
\t\tvar key := "sound_%d" % i
\t\tif _triggered_event_keys.has(key):
\t\t\tcontinue
\t\tvar snd: Dictionary = events_ms["sounds"][i]
\t\tif current_ms >= float(snd.get("timeMs", 0.0)):
\t\t\t_triggered_event_keys[key] = true
\t\t\taudio_cue_triggered.emit(String(snd.get("soundName", snd.get("key", ""))))

func _on_sprite_animation_finished() -> void:
\tanimation_finished_shinobi.emit(_current_anim)
`;
}
