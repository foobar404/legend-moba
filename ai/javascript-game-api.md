# JavaScript game API

Create or edit `.js` files in the project's `scripts/` folder and attach them from the scene root's **Scripts** section. Scene files store every attached JavaScript file in one ordered `scriptFiles` list. This includes files authored visually in LogicGraph view: they are still JavaScript scripts and run in the same sandboxed runtime as other attached files. Every scene script runs for each instance of the scene, including nested scene instances, and can access that instance's hierarchy through `scene.children`. A planar scene (`dimension: "2d"`) uses the XY plane, an orthographic active camera, and planar physics constraints; `dimension: "3d"` uses full 3D behavior. Vectors always have three components.

Project-wide JavaScript files can be listed in the project's script collection and execute in the root scene context. Ordinary object nodes and UI nodes do not have script attachment sections.

Each scene script runs in an isolated sandbox and receives the `game` API and its scene-root `scene` reference. Scripts are evaluated asynchronously, so top-level `await` is supported. 2D UI nodes do not own scripts; scene scripts can query 2D UI nodes through the asynchronous DOM handles described in the [UI guide](./ui-panels.md). Scripts do not have access to Node.js, the editor DOM, or project files. Network APIs and external resource loading are blocked. Write classic JavaScript scripts; `import` and `export` are not supported. Most engine API calls are asynchronous and return promises; `game.createNode(type)` returns synchronously. Invalid arguments, missing nodes, unavailable engine features, and runtime failures are reported as errors; use `try`/`catch` when a script needs to recover from a failed call.

The built-in JavaScript editor provides completions and hover documentation for `game`, `scene`, `THREE`, and common node properties and methods across JavaScript files. The global `THREE` is the Three.js namespace used by the runtime; its constructors and utilities run inside the script sandbox. Scene nodes remain accessed through the supported `scene` and `game` APIs.
The global `scene` is a live node reference to the attached scene's marked root node, with its node properties, children, and node methods. `scene.dimension` is the writable `"2d"` or `"3d"` mode of the active project scene. Use `game.scene.get()` for the project scene's `{ id }` metadata.

Limits: a scene can attach up to 132 JavaScript files; each file can contain up to 1,000,000 characters, and all attached JavaScript files together can contain up to 4,000,000 characters.

## LogicGraph runtime coverage

The visual graph catalog uses generic nodes for the same runtime capabilities: lifecycle, Scene Update delta and elapsed time, input, axis, pointer, timer, physics, signal, and entity-lifecycle events; global run-scoped typed state; nested property access; and scene-node creation, movement, and removal. API queries cover scene metadata and node lookup, project assets, and physics queries. API calls cover scene switching, asset loading, physics actions and vectors, audio, sprite animation, signal emission, logging, and entity/property operations. Scene-node property writes use the same validated runtime property paths as JavaScript scripts.

The JavaScript-to-LogicGraph converter maps supported script constructs onto the visible node library. It is intentionally not a general JavaScript compiler: constructs without a faithful visual equivalent are skipped and reported as Logic Gaps.
Signal payloads can use the LogicGraph value types; dynamic values still need to be expressible by visible value nodes.

## JavaScript-to-LogicGraph import

LogicGraph view is a visual editor for JavaScript scripts. Graph-authored scripts are loaded from and saved to their `.js` files under `scripts/`. Ordinary JavaScript can be previewed and converted to visible nodes; importing or editing never creates a separate graph attachment. Any attached source remains a JavaScript script and is executed by the same runtime.

The converter supports inline lifecycle, input, axis, pointer, timer, entity-lifecycle, physics, and signal callbacks; common literals and expressions; property reads and writes; scene-node, asset, and physics queries; typed state; entity creation, spawning, and destruction; delay and logging; and supported scene, physics, audio, animation, and signal calls. It also recognizes the matching graph-export helpers so graph-authored JavaScript can be reconstructed. Multiple scalar arguments to `console.log` and `game.log` are joined into one message. `scene.children` queries and iteration are supported.

Initialized top-level `const` bindings with representable values are imported as graph values. Written top-level `let` bindings use graph state, so supported writes persist across event callbacks and later reads after branches or loops observe the updated value. Read-only top-level `let` bindings remain ordinary graph values. Supported executable top-level statements are placed under a scene-start event because LogicGraph has no module-evaluation event. Logging an entity value such as `scene` logs its entity ID rather than the full JavaScript proxy object; unsupported arrays and other object values remain Logic Gaps.

Unsupported statements and syntax are listed as **Logic Gaps** with source locations. Supported statements after a gap continue to convert when their control flow remains clear; unsupported return/throw or loop-exit behavior can stop the affected path. Detached `game.createNode` workflows, helper-function inlining, dynamic function calls, `try`/`catch`, `for...in`, `do...while`, `break`/`continue` loop exits, and API calls without a matching visible node are not converted. Import creates only the supported graph portion and does not silently translate unsupported behavior.

## LogicGraph-to-JavaScript export

Select a `.js` script from the **Scripts** selector, then open the **LOGIC GRAPH → JAVASCRIPT** tab to preview JavaScript generated from the current graph. Choose **OVERWRITE JS FILE** to explicitly replace that selected script; the graph is not changed. Any unsupported or invalid graph behavior is listed as a **Logic Gap** and blocks overwriting, so export cannot silently drop graph behavior.

The exporter preserves the selected script and its scene-script references. If the selected script and another implementation remain attached, both may run and duplicate behavior; disable or remove one if only one implementation should execute. It expands reusable groups and emits JavaScript for the supported graph nodes and control flow. Unsupported nodes, invalid operations, or graph shapes are reported as Logic Gaps and block overwriting rather than silently dropping behavior.

## Lifecycle

```js
game.onStart(async ({ sceneId, dimension }) => {
  game.log(`Started ${sceneId} (${dimension})`);
});

game.onUpdate(async ({ deltaSeconds, elapsedSeconds }) => {
  // Update gameplay state here.
});

game.onStop(() => {
  // Release script-owned state.
});
```

The callback's `dimension` reports the scene mode (`"2d"` or `"3d"`); it does not select a separate scripting API. Each registration returns an unsubscribe function. Update callbacks are not run concurrently; if an asynchronous update takes longer than a frame, intermediate update callbacks may be skipped.

## Global game state

`game.state` stores JSON-compatible values in memory for the current Play session. The store is shared by JavaScript scripts and LogicGraph scripts across scenes, including scene switches. Values are cleared when Play ends or restarts; use `game.save` and `game.load` for data that must persist in IndexedDB.

```js
await game.state.set('score', 10);
const score = await game.state.get('score', 0);
```

`get(key, fallback)` returns the stored value, including `null`, or the fallback only when the key has not been set. `set(key, value)` stores a JSON-compatible value. Both methods are asynchronous and should be awaited. Older scoped calls such as `game.state.get('scene', key, fallback)` are still accepted for compatibility, but the scope is ignored.

## Three.js and save data

The global `THREE` exposes the Three.js namespace used by Flux, including its math types, scene-graph classes, geometries, materials, and renderer. It is available in every JavaScript scene and UI script. Scripts still use the `scene` and `game` APIs to access live project nodes.

Use `game.save(key, value)` and `game.load(key)` to persist JSON data in IndexedDB. Keys are non-empty strings up to 256 characters and are shared by games on the same browser origin. Save data must be JSON-serializable; `game.load` returns the parsed value or `null` when the key has not been saved. Storage failures reject the returned promise.

```js
game.onStart(async () => {
  const progress = await game.load("progress");
  if (progress) {
    game.log("Loaded level:", progress.level);
  }

  await game.save("progress", { level: 1, coins: 0 });
});
```

## Script parameters

Declare editor-overridable parameters with a top-level `game.params` call. Defaults must be literal strings, finite numbers, booleans, or three-number vectors, and parameter names must be unique across the scene's attached scripts.

```js
game.params({
  speed: 5,
  invulnerable: false,
  title: "Runner",
  spawnOffset: [0, 1, 0]
});

game.onStart(() => {
  game.log(game.params.speed);
});
```

Declared values appear in the scene-root inspector and, for reusable scenes, in each scene-instance inspector. Scene-level values and per-instance overrides are saved with the scene. Parameter edits apply the next time the game scripts start; scripts cannot change parameter values themselves. A parameter's value type must match its declared default.

## Project assets

Scripts can list project assets, look them up by ID, and ask the runtime to load them:

```js
const textures = await game.assets.list('texture');
const textureReference = textures[0];
if (textureReference) {
  const texture = await game.assets.load(textureReference.id);
  const sprite = scene.getNode('Player Sprite');
  sprite.textureAssetId = texture.id;
}
```

`game.assets.list(kind)` accepts `model`, `audio`, `texture`, or `material`; omit `kind` to list all assets. `game.assets.get(id)` returns the asset metadata or `null`. `game.assets.load(id)` preloads the asset through Flux's runtime and returns its metadata, including `id`, `name`, `fileName`, `kind`, and `sizeBytes`. For material assets, the loaded result also contains a `material` object that can be assigned to a compatible 3D node, for example `model.material = loadedMaterial.material`. Use the returned asset ID in node properties such as `assetId`, `textureAssetId`, `skybox`, or a material map. Raw URLs and file access are not exposed to scripts.

## Input, signals, and physics events

```js
game.input.on("pressed", async (event) => {
  if (event.control === "space") {
    await game.physics.applyImpulse(playerId, [0, 8, 0]);
  }
});

game.signals.on("door-opened", (payload) => {
  game.log("Door signal:", payload);
});

game.physics.on("collision", "enter", (event) => {
  game.log("Collision:", event.entityIds);
});

game.input.onAxis({ device: "gamepad", control: "left-x" }, ({ value }) => {
  game.log("Horizontal input:", value);
});

game.pointer.onMove(({ deltaX, deltaY, x, y }) => {
  game.log("Pointer:", x, y, deltaX, deltaY);
});

game.timers.schedule(1000, true, () => {
  game.log("One second elapsed");
});

game.entities.on("spawned", (event) => {
  game.log("Spawned:", event.entity);
});

const startButton = scene.getNode("Start");
if (startButton) {
  game.ui.on(startButton.id, "click", ({ nodeId, componentId, componentType }) => {
    game.log("Clicked UI component:", nodeId, componentId, componentType);
  });
}

const nameField = scene.getNode("Name");
if (nameField) {
  game.ui.on(nameField.id, "input", ({ value }) => {
    game.log("Name:", value);
  });
}
```

- `game.input.on("pressed" | "released", callback)` receives `device`, `control`, and `phase`, with `entityId` and `pointerId` when applicable. Space is normalized to `"space"`; mouse buttons use `"primary"`, `"secondary"`, or `"middle"` across editor play and shared games. Other keyboard controls use the runtime's key name.
- Each 3D UI node has exactly one component and uses the node's transform; create another node for each additional component. `game.ui.on(nodeId, event, callback)` listens to that component, while `game.ui.on(nodeId, componentId, event, callback)` filters to a specific component. Mouse clicks and touch taps emit `click` by default. Toggle and Checkbox emit `change` with `"true"` or `"false"`; Slider emits `input` while dragging and `change` on release with its numeric value as a string; Dropdown emits `change` with the previous or next selected option when its left or right arrow is clicked, wrapping at either end. Events include `componentId` and `componentType`; pointer-generated events include device/control data. Text-input events include the current `value`; text inputs accept typed characters, Backspace, Enter, and Escape while focused. All registrations return an unsubscribe function.
- `game.input.onAxis(options, callback)` supports keyboard and gamepad axes and receives `value` and `deltaSeconds`. `game.pointer.onMove(callback)` receives pointer `deltaX`, `deltaY`, and normalized screen `x`/`y`.
- `game.timers.schedule(milliseconds, repeat, callback)` registers a timer; `game.timers.delay(seconds)` returns a promise. `game.entities.on("spawned" | "destroyed", entityId?, callback)` receives the affected entity ID.
- `game.signals.on(name, callback)` receives signals from LogicGraph, scene scripts, and UI scripts, including signals emitted by the same runtime. `game.signals.emit(name, payload)` sends structured-cloneable payloads to JavaScript runtimes and to LogicGraph when the payload is representable there (default: an empty string). Functions anywhere in a payload are sent as async callable references that run in the originating runtime and preserve its closure; invoking one returns a promise, and callback errors reject it. Non-cloneable values such as symbols or DOM nodes reject the emission.
- `game.physics.on("collision" | "trigger", "enter" | "leave", options?, callback)` receives `type`, `phase`, `entityIds`, `started`, `otherEntity`, and an optional `triggerId`. Options can filter by `entityId` or, for trigger events, `triggerId`.
- All event registrations return an unsubscribe function.

## Scene and nodes

```js
const player = scene.getNode("Player");

if (player) {
  player.position[0] = 2;
  player.enabled = false;
  console.log(player.children);
}
```

- `game.scene.get()` returns `{ id }`.
- `game.scene.switch(sceneId)` switches to another project scene when scene switching is configured for the current game.
- `scene` is the scene-root node reference; `scene.children` contains its child nodes. Each node exposes its serialized properties directly and has a `children` array containing its child nodes. `scene.id` is the root node ID, not the project scene ID. Assign `"2d"` or `"3d"` to `scene.dimension` on the active project scene root to switch modes; switching restarts that scene's runtime. A root inside a nested scene instance can read its own dimension but cannot switch modes.

```js
scene.dimension = "2d";
```

- `scene.getNode(nameOrIdOrType)` searches the root node and its descendants; `node.getNode(nameOrIdOrType)` searches that node and its descendants, including itself. Both prefer ID/name matches, then match the first node with the requested type in recursive depth-first order, returning a live node reference or `null`.
- In play mode, a `ui` node exposes `querySelector(selector)` and `querySelectorAll(selector)`, which asynchronously return remote element handles. The DOM stays inside the isolated UI document; handles are not DOM nodes and their methods are asynchronous. For example:

  ```js
  game.onStart(async () => {
    const hud = scene.getNode("HUD");
    if (!hud) return;

    const nameInput = await hud.querySelector("#player-name");
    if (nameInput) {
      await nameInput.setValue("Alex");
      console.log(await nameInput.getValue());
    }

    const buttons = await hud.querySelectorAll("button");
    for (const button of buttons) {
      await button.setAttribute("aria-pressed", "false");
    }
  });
  ```

  UI element handles support nested queries, `getProperty`/`setProperty`, `getAttribute`/`setAttribute`/`removeAttribute`, `getValue`/`setValue`, `getTextContent`/`setTextContent`, `click`, `focus`, and `blur`. Property access is limited to common form, text, and state fields; setting a value, checked state, or selected state dispatches `input` and `change` events.
- Node objects keep their identity across synchronizations. Their properties and children are refreshed when a script callback starts, so changes made by the engine or physics are visible on the next callback.
- Every serialized property for a node's type is available on its live node reference and can be assigned, including nested objects, vectors, and arrays. Changes are validated against the scene schema and applied when the callback finishes. For example:

  ```js
  player.position[0] = 2;
  player.enabled = false;
  sprite.animation = {
    frameWidth: 32,
    frameHeight: 32,
    frameCount: 6,
    framesPerSecond: 12,
    loop: true
  };
  ```

  Assign `undefined` to clear an optional property. Scene-level settings are available from the marked root node as `scene.settings`; every scene mode exposes `worldEnvironment` and `physics`. The world environment is also represented as a `world-environment` child node of the scene root, so it can be found with `scene.getNode('world-environment')` and edited like other nodes. For example:

  ```js
  const environment = scene.getNode('world-environment');
  environment.background = '#252936';
  environment.fog = { color: '#aabbcc', near: 10, far: 100 };
  ```

  Assign `undefined` to `environment.fog` to disable fog. The older `scene.settings.worldEnvironment` access remains supported.

### Editable node property reference

The following properties are available on live node references. Assign either a whole nested value or an individual nested property; vectors can be edited by index (`position[0]`) or axis (`position.x`). Optional properties can be cleared by assigning `undefined`. Property values are checked against the scene schema.

Every node has `name` (optional string), `enabled` (optional boolean), `exportedProperties` (optional string array for scene-instance overrides), `physicsType` (optional `"static"`, `"dynamic"`, or `"kinematic"`), `mass` (optional number), `lockRotation` (optional boolean), `renderOrder` (optional number), and three-number `position`, `rotation`, and `scale` vectors. Node `id`, `type`, `parentId`, and `isSceneRoot` are read-only, as is the `children` collection; change hierarchy with `addChild`, `moveTo`, and `remove`.

The marked scene root additionally exposes writable `dimension` (`"2d"` or `"3d"`, on the active project scene only) and `settings`. `settings.physics.gravity` is a three-number vector. `settings.worldEnvironment` has the same properties as the `world-environment` node described below.

Node-specific properties:

- `group`, `path`, and `point` have no additional serialized properties. A path's points are child `point` nodes, each with its own transform.
- `animation` has `animation.snapshots`, an ordered array of snapshots. Each snapshot stores descendant node transforms in `transforms` by node ID and has `duration` (seconds) for the tween to the next snapshot. Snapshots include position, rotation, scale, and supported material albedo (`material.baseColor`) and opacity; `null` clears a node-level material override to restore its source value. `animation.loop` controls playback and `animation.pingPong` reverses it.
- `geometry` has `geometryType` (`"box"`, `"sphere"`, `"plane"`, `"circle"`, `"triangle"`, `"cylinder"`, `"cone"`, `"capsule"`, or `"torus"`), `color`, three-number `size`, `roughness`, `metalness`, and optional `material` overrides (see **Material overrides**).
- `model` has optional `assetId`, `modelPartIndex`, and `animation` (clip name), plus `autoPlay`, `loop`, and optional `material` overrides.
- `scene-instance` has `sceneId` and `overrides`. Each override contains `entityPath` (string array), `property` (property path), and `value` (string, number, boolean, or three-number vector).
- `camera` has `projection` (`"perspective"` or `"orthographic"`), `active`, `orbitControls`, `fieldOfView` (degrees), `orthographicSize`, `nearClip`, and `farClip`.
- `light` has `lightType` (`"directional"`, `"point"`, `"spot"`, `"hemisphere"`, or `"rect-area"`), `color`, `intensity`, `range`, `angle` (radians), and `castShadow`.
- `audio` has optional `assetId`, `volume`, `loop`, `spatial`, `refDistance`, and `maxDistance`.
- `collider` has `shape` (`"box"`, `"sphere"`, `"capsule"`, `"convex-hull"`, or `"trimesh"`), three-number `size`, `friction`, `restitution`, and `isSensor`.
- `trigger-area` has the same `shape` and `size` properties as a collider, plus `eventName`.
- `ui` has optional `customHtml`, `customCss`, and `overlay`.
- `world-ui` has `billboard`, one `components[0]` component (see **World UI component properties**), and optional `material` overrides.
- `particle-effect` has `shape` (`{ type: "point" }`, `{ type: "sphere", radius }`, `{ type: "box", size }`, or `{ type: "cone", angle }`), optional `renderMode` (`"point"`, `"geometry"`, or `"sprite"`), optional `geometryType` and `textureAssetId`, plus `particleCount`, `color`, `opacity`, `particleSize`, `lifetime`, `speed`, and `loop`. Its optional sprite-sheet `animation` has `frameWidth`, `frameHeight`, `frameCount`, `framesPerSecond`, and `loop`.
- `fog-volume` has three-number `size`, `color`, and `density`.
- `decal` has optional `textureAssetId`, `width`, `height`, and `depth`.
- `sprite` has optional `textureAssetId` and `color`, `billboard`, optional `textureCrop`, and optional sprite-sheet `animation`. `textureCrop` has `width`, `height`, `offsetX`, `offsetY`, and optional `unit` (`"pixels"` or `"normalized"`). `animation` has optional `enabled`, `frameWidth`, `frameHeight`, and `sequences`; each sequence has `name`, `frames`, `framesPerSecond`, and `loop`. A frame is either a number or a rectangle with `x`, `y`, `width`, and `height`.
- `world-environment` (the root's environment child) has `background`, optional `skyboxGradient` stops (`position`, `color`), optional `skybox` asset reference, optional `skyboxPreset` (`"clear-midday"`, `"partly-cloudy"`, `"dense-overcast"`, `"warm-sunset"`, `"blue-hour"`, or `"moonlit-night"`), optional `fog` (`color`, `near`, `far`), and optional `lighting` (`ambientColor`, `ambientIntensity`).

**Material overrides** are nested under `material`. They include `shaderMode` (`"pbr"`, `"physical"`, `"lambert"`, `"phong"`, `"unlit"`, `"toon"`, `"wireframe"`, `"normal"`, or `"custom-glsl"`), `customVertexShader`, `customFragmentShader`, `baseColor`, `roughness`, `metalness`, `clearcoat`, `clearcoatRoughness`, `specularColor`, `shininess`, `emissiveColor`, `emissiveIntensity`, `opacity`, `transparent`, `alphaTest`, `side` (`"front"`, `"back"`, or `"double"`), `flatShading`, `envMapIntensity`, `normalScale`, `aoMapIntensity`, and the optional asset-map properties `baseColorMap`, `roughnessMap`, `metalnessMap`, `normalMap`, `aoMap`, `emissiveMap`, and `alphaMap`.

**World UI component properties** are nested under `components[0]`. The component has `id`, `type` (`"container"`, `"text"`, `"button"`, `"image"`, `"text-input"`, `"toggle"`, `"slider"`, `"dropdown"`, `"checkbox"`, or `"progress-bar"`), `backgroundColor`, `cornerRadius`, `activeBackgroundColor`, optional `textureAssetId`, `text`, `textColor`, `fontSize`, `placeholder`, `value`, `checked`, `min`, `max`, `step`, `numberValue`, `options` (string array), and `selectedIndex`.

- Invalid property paths, values, and scene settings are reported as script errors. Node identity (`id`, `type`, and `parentId`), `isSceneRoot`, and the `children` hierarchy remain read-only; use `addChild`, `moveTo`, and `remove` for supported hierarchy operations.
- `game.createNode(type)` synchronously returns an undocked live node reference. Attach it with `await parent.addChild(node)` or `await node.moveTo(parent)`. `parent.addNode(type)` creates and attaches a child, resolving to its live node reference. `node.addChild({ type: "group", ... })` remains available for creating a configured group.
- Type names are lowercase built-in node types shared by both scene modes. `point` nodes represent transformable 3D positions, and new `path` nodes start with two Point children; paths require at least two Point children. Unsupported types are rejected instead of silently becoming groups; the root-only `world-environment` node cannot be attached as a child.
- Assigning an asset-backed property updates the live runtime after the asset loads. This includes model and sprite assets, 3D UI and decal textures, sprite-mode particle textures, audio references for later playback, and PBR material maps on geometry or model nodes; failed loads reject the property write without changing the node definition.
- Structural operations are asynchronous except for `game.createNode`. Moves preserve local transforms, and moves that create a hierarchy cycle are rejected.
- `node.remove()` removes that node and all its descendants. Scene root nodes cannot be moved or removed. Physics bindings for a moved subtree are rebuilt before the operation completes.
- New nodes receive editor-style default properties, which can be changed on the detached reference before attaching it. Vectors always use three components.

```js
const root = scene;
const player = root.getNode("Player");
const detached = game.createNode("group");
detached.name = "Effects";
const effects = await root.addChild(detached);
const child = await effects.addNode("geometry");

if (player) {
  await player.moveTo(effects);
}

game.signals.on("remove-effects", async () => {
  await effects.remove();
});
```

## Physics, audio, and animation

```js
await game.physics.applyAcceleration(playerId, [0, -9.8, 0], deltaSeconds);
await game.physics.applyImpulse(playerId, [0, 5, 0]);
await game.audio.play("jump-audio", 0.8);
await game.animation.playSprite("player-sprite", "run");
```

- `game.physics.applyAcceleration(entityId, acceleration, deltaSeconds)` and `applyImpulse(entityId, impulse)` operate on supported physics bodies using three-component vectors. Planar scenes constrain physics to the XY plane.
- `game.physics.raycast(origin, direction, maxDistance)`, `overlapSphere(center, radius)`, and `isGrounded(entityId, distance)` are available in both scene modes. `raycast` returns `{ entityId, point, normal, distance }` or `null`; `overlapSphere` returns matching entity IDs.
- `game.audio.play(entityId, volume = 1)` plays an audio entity once. Volume must be between 0 and 1.
- `game.animation.playSprite(entityId, sequenceName)` plays a named sprite animation sequence.

## Logging and errors

Flux logs each attached scene script once when it loads, including its project path. Use `console.log(...values)` or `game.log(...values)` for script diagnostics; both appear in Flux's Logs workspace. Callback exceptions are reported with the script path. Calls that fail reject their promise; for example:

```js
try {
  await game.audio.play("missing-audio");
} catch (error) {
  game.log("Could not play audio:", error.message);
}
```
