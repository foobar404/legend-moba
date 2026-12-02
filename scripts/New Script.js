const SETTINGS = {
  playerSpeed: 15,
  playerJumpSpeed: 5.5 * Math.sqrt(3),
  playerJumpGravity: 28,
  playerAttackRange: 3.8,
  playerAttackDamage: 36,
  playerAttackCooldown: 0.55,
  cameraOrbitSensitivity: 0.0025,
  cameraMinElevation: 0.1,
  cameraMaxElevation: 1.35,
  playerMaxHealth: 100,
  playerLives: 3,
  respawnSeconds: 2,
  minionSpeed: 1.15,
  minionMaxHealth: 60,
  minionDamage: 12,
  minionAttackRange: 1.5,
  minionAttackCooldown: 1,
  rangedMinionMaxHealth: 36,
  rangedMinionDamage: 9.6,
  rangedMinionPlayerDamage: 6.4,
  rangedMinionAttackRange: 3.5,
  rangedMinionAttackCooldown: 1.4,
  minionWaveInterval: 12,
  minionsPerWave: 5,
  maxMinionsPerTeam: 9,
  coreMaxHealth: 450,
  towerMaxHealth: 300,
  towerAttackRange: 9,
  towerDamagePerSecond: 16,
  towerRayRadius: 0.07,
  playerLaneLimit: 32.6,
  playerSpawnZ: 28.4,
  minionSpawnZ: 23
};

const PLAYER_ATTACK_ANIMATION = "front_kick_02.001";
const PLAYER_RUN_ANIMATION = "run";
const PLAYER_JUMP_ANIMATION = "dive";
const MINION_MELEE_ATTACK_ANIMATION = "double fist smash";
const MINION_PROFILES = {
  melee: {
    maxHealth: SETTINGS.minionMaxHealth,
    damage: SETTINGS.minionDamage,
    playerDamage: 8,
    attackRange: SETTINGS.minionAttackRange,
    playerRange: 1.9,
    towerRange: 1.9,
    coreRange: 1.7,
    coreDamage: 15,
    attackCooldown: SETTINGS.minionAttackCooldown
  },
  ranged: {
    maxHealth: SETTINGS.rangedMinionMaxHealth,
    damage: SETTINGS.rangedMinionDamage,
    playerDamage: SETTINGS.rangedMinionPlayerDamage,
    attackRange: SETTINGS.rangedMinionAttackRange,
    playerRange: SETTINGS.rangedMinionAttackRange,
    towerRange: SETTINGS.rangedMinionAttackRange,
    coreRange: SETTINGS.rangedMinionAttackRange,
    coreDamage: SETTINGS.rangedMinionDamage,
    attackCooldown: SETTINGS.rangedMinionAttackCooldown
  }
};
const MINION_WAVE_FORMATION = [
  { kind: "melee", laneOffset: -1, forwardOffset: 1.25 },
  { kind: "melee", laneOffset: 0, forwardOffset: 1.25 },
  { kind: "melee", laneOffset: 1, forwardOffset: 1.25 },
  { kind: "ranged", laneOffset: -0.5, forwardOffset: 0 },
  { kind: "ranged", laneOffset: 0.5, forwardOffset: 0 }
];
const heldKeys = new Set();
const minions = [];
const projectiles = [];
const towers = [];
let runtimeNodes;

let player;
let playerModel;
let currentPlayerAnimation = null;
let pendingPlayerAnimation = null;
let pendingPlayerAnimationLoop = false;
let meleeMinionTemplate;
let rangedMinionTemplate;
let playerHealthFill;
let camera;
let friendlyCore;
let friendlyCoreHealthFill;
let friendlyCoreBody;
let enemyCore;
let enemyCoreHealthFill;
let enemyCoreBody;
let playerHealth = SETTINGS.playerMaxHealth;
let lives = SETTINGS.playerLives;
let playerGroundY = 0.1;
let jumpVelocity = 0;
let isJumping = false;
let friendlyCoreHealth = SETTINGS.coreMaxHealth;
let enemyCoreHealth = SETTINGS.coreMaxHealth;
let attackCooldown = 0;
let attackQueued = false;
let waveClock = SETTINGS.minionWaveInterval;
let respawnClock = 0;
let aimYaw = 0;
let orbitYaw = 0;
let orbitPitch = 0;
let orbitDistance = 4;
let waveSpawnInProgress = false;
let running = false;
let gameOver = false;

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function movementKeyFromEvent(event) {
  const aliases = {
    w: "w",
    keyw: "w",
    keyboardw: "w",
    up: "w",
    arrowup: "w",
    s: "s",
    keys: "s",
    keyboards: "s",
    down: "s",
    arrowdown: "s",
    a: "a",
    keya: "a",
    keyboarda: "a",
    left: "a",
    arrowleft: "a",
    d: "d",
    keyd: "d",
    keyboardd: "d",
    right: "d",
    arrowright: "d"
  };

  for (const value of [event.control, event.key, event.code]) {
    if (value === undefined || value === null) {
      continue;
    }
    const key = String(value).toLowerCase().replace(/[^a-z]/g, "");
    if (aliases[key]) {
      return aliases[key];
    }
  }
  return null;
}

function requireNode(name) {
  const node = scene.getNode(name);
  if (!node) {
    throw new Error(`Required scene node "${name}" was not found.`);
  }
  return node;
}

function readPosition(node) {
  return [node.position[0], node.position[1], node.position[2]];
}

function updateOrbitCamera() {
  const horizontalDistance = Math.cos(orbitPitch) * orbitDistance;
  const sinYaw = Math.sin(orbitYaw);
  const cosYaw = Math.cos(orbitYaw);
  const sinPitch = Math.sin(orbitPitch);
  const cosPitch = Math.cos(orbitPitch);
  const playerPosition = readPosition(player);
  const cameraPosition = [
    playerPosition[0] + sinYaw * horizontalDistance,
    playerPosition[1] + sinPitch * orbitDistance,
    playerPosition[2] + cosYaw * horizontalDistance
  ];
  const currentCameraPosition = readPosition(camera);
  if (
    Math.abs(cameraPosition[0] - currentCameraPosition[0]) > 0.0001 ||
    Math.abs(cameraPosition[1] - currentCameraPosition[1]) > 0.0001 ||
    Math.abs(cameraPosition[2] - currentCameraPosition[2]) > 0.0001
  ) {
    camera.position = cameraPosition;
  }

  const cameraRotation = [
    Math.atan2(-sinPitch, cosPitch * cosYaw),
    Math.asin(clamp(cosPitch * sinYaw, -1, 1)),
    Math.atan2(sinPitch * sinYaw, cosYaw)
  ];
  if (
    Math.abs(cameraRotation[0] - camera.rotation[0]) > 0.0001 ||
    Math.abs(cameraRotation[1] - camera.rotation[1]) > 0.0001 ||
    Math.abs(cameraRotation[2] - camera.rotation[2]) > 0.0001
  ) {
    camera.rotation = cameraRotation;
  }
}

function distanceOnGround(first, second) {
  return Math.hypot(first[0] - second[0], first[2] - second[2]);
}

function updateHealthFill(node, health, maximum) {
  node.scale = [Math.max(0.01, health / maximum), 1, 1];
}

function setBaseHealth(team, amount) {
  if (team === "blue") {
    friendlyCoreHealth = Math.max(0, friendlyCoreHealth - amount);
    updateHealthFill(friendlyCoreHealthFill, friendlyCoreHealth, SETTINGS.coreMaxHealth);
    if (friendlyCoreHealth === 0) {
      finishGame("defeat");
    }
    return;
  }

  enemyCoreHealth = Math.max(0, enemyCoreHealth - amount);
  updateHealthFill(enemyCoreHealthFill, enemyCoreHealth, SETTINGS.coreMaxHealth);
  if (enemyCoreHealth === 0) {
    finishGame("victory");
  }
}

function findEnemyTower(team) {
  return towers.find((tower) => tower.team !== team && tower.health > 0) || null;
}

function damageTower(tower, amount) {
  tower.health = Math.max(0, tower.health - amount);
  updateHealthFill(tower.healthFill, tower.health, SETTINGS.towerMaxHealth);
  if (tower.health === 0) {
    if (tower.body.type === "geometry") {
      tower.body.color = "#74797c";
    }
    if (tower.crown && tower.crown.type === "geometry") {
      tower.crown.color = "#74797c";
    }
  }
}

async function initializeTowers() {
  towers.length = 0;
  for (const team of ["blue", "red"]) {
    const isBlue = team === "blue";
    const name = `${isBlue ? "Blue" : "Red"} Tower`;
    const node = requireNode(name);
    const body = scene.getNode(`${name} Body`) ||
      findTemplateDescendant(node, (child) => child.type === "model") ||
      findTemplateDescendant(
        node,
        (child) => child.name.toLowerCase().includes("body")
      );
    if (!body) {
      throw new Error(`Required tower body for "${name}" was not found.`);
    }
    const tower = {
      team,
      node,
      body,
      crown: scene.getNode(`${name} Crown`),
      healthFill: requireNode(`${name} Health`),
      health: SETTINGS.towerMaxHealth,
      ray: game.createNode("geometry")
    };

    tower.ray.name = `${name} Defense Ray`;
    tower.ray.enabled = false;
    tower.ray.physicsType = "static";
    tower.ray.geometryType = "cylinder";
    tower.ray.color = "#ff2020";
    tower.ray.size = [SETTINGS.towerRayRadius, 1, SETTINGS.towerRayRadius];
    tower.ray.roughness = 0.35;
    tower.ray.metalness = 0;
    tower.ray.renderOrder = 10;

    tower.node.enabled = true;
    tower.body.enabled = true;
    if (tower.crown) {
      tower.crown.enabled = true;
    }
    tower.healthFill.enabled = true;
    if (tower.body.type === "geometry") {
      tower.body.color = isBlue ? "#5d9ec2" : "#c77b72";
    }
    if (tower.crown && tower.crown.type === "geometry") {
      tower.crown.color = isBlue ? "#75b5d5" : "#db827a";
    }
    tower.healthFill.color = isBlue ? "#75b5d5" : "#db827a";
    updateHealthFill(tower.healthFill, tower.health, SETTINGS.towerMaxHealth);
    await runtimeNodes.addChild(tower.ray);
    if (!running) {
      return;
    }
    towers.push(tower);
  }
}

function updateTowerRay(tower, target) {
  if (!target || !tower.ray) {
    if (tower.ray) {
      tower.ray.enabled = false;
    }
    return;
  }

  const towerPosition = readPosition(tower.node);
  const bodyPosition = readPosition(tower.body);
  const rayHeight = tower.body.type === "geometry"
    ? tower.body.size[1] * tower.body.scale[1] / 2
    : tower.body.scale[1] * 0.75;
  const start = [
    towerPosition[0] + bodyPosition[0],
    towerPosition[1] + bodyPosition[1] + rayHeight,
    towerPosition[2] + bodyPosition[2]
  ];
  const targetPosition = readPosition(target.node);
  const end = [targetPosition[0], targetPosition[1] + 0.65, targetPosition[2]];
  const direction = [
    end[0] - start[0],
    end[1] - start[1],
    end[2] - start[2]
  ];
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  if (length <= 0.001) {
    tower.ray.enabled = false;
    return;
  }

  const horizontalLength = Math.hypot(direction[0], direction[2]);
  tower.ray.position = [
    (start[0] + end[0]) / 2,
    (start[1] + end[1]) / 2,
    (start[2] + end[2]) / 2
  ];
  tower.ray.rotation = [
    0,
    Math.atan2(direction[2], -direction[0]),
    Math.atan2(horizontalLength, direction[1])
  ];
  tower.ray.scale = [1, length, 1];
  tower.ray.enabled = true;
}

function findTowerTarget(tower) {
  const towerPosition = readPosition(tower.node);
  const minion = findEnemyMinion(
    tower.team,
    towerPosition,
    SETTINGS.towerAttackRange
  );
  let target = minion
    ? { type: "minion", node: minion.node, minion }
    : null;
  let targetDistance = minion
    ? distanceOnGround(towerPosition, readPosition(minion.node))
    : SETTINGS.towerAttackRange;

  if (tower.team === "red" && player.enabled !== false && respawnClock === 0) {
    const playerDistance = distanceOnGround(towerPosition, readPosition(player));
    if (playerDistance < targetDistance) {
      target = { type: "player", node: player };
    }
  }

  return target;
}

function finishGame(result) {
  if (gameOver) {
    return;
  }

  gameOver = true;
  attackQueued = false;
  if (result === "victory") {
    enemyCoreBody.color = "#76b38a";
  } else {
    friendlyCoreBody.color = "#c46e68";
  }
}

function damagePlayer(amount) {
  if (respawnClock > 0 || gameOver) {
    return;
  }

  playerHealth = Math.max(0, playerHealth - amount);
  updateHealthFill(playerHealthFill, playerHealth, SETTINGS.playerMaxHealth);
  if (playerHealth > 0) {
    return;
  }

  lives -= 1;
  isJumping = false;
  jumpVelocity = 0;
  player.position[1] = playerGroundY;
  if (lives <= 0) {
    lives = 0;
    finishGame("defeat");
    return;
  }

  respawnClock = SETTINGS.respawnSeconds;
  player.enabled = false;
}

function findEnemyMinion(team, position, maxDistance) {
  let closest = null;
  let closestDistance = maxDistance;

  for (const candidate of minions) {
    if (candidate.team === team || candidate.health <= 0) {
      continue;
    }

    const distance = distanceOnGround(position, readPosition(candidate.node));
    if (distance < closestDistance) {
      closest = candidate;
      closestDistance = distance;
    }
  }

  return closest;
}

function isTargetInFront(targetPosition, maxDistance) {
  const playerPosition = readPosition(player);
  const deltaX = targetPosition[0] - playerPosition[0];
  const deltaZ = targetPosition[2] - playerPosition[2];
  const distance = Math.hypot(deltaX, deltaZ);
  if (distance > maxDistance || distance === 0) {
    return false;
  }

  const facingYaw = player.rotation[1];
  const facingX = -Math.sin(facingYaw);
  const facingZ = -Math.cos(facingYaw);
  const facingDot = (deltaX * facingX + deltaZ * facingZ) / distance;
  return facingDot > 0.25;
}

function setPlayerAnimation(animation, loop, restart = false) {
  if (!restart && (
    pendingPlayerAnimation === animation ||
    (currentPlayerAnimation === animation && playerModel.autoPlay)
  )) {
    return;
  }

  playerModel.autoPlay = false;
  playerModel.animation = undefined;
  currentPlayerAnimation = null;
  pendingPlayerAnimation = animation;
  pendingPlayerAnimationLoop = loop;
}

function setMinionAnimation(minion, animation, loop, restart = false) {
  if (
    minion.body.type !== "model" ||
    !animation ||
    (!restart && (
      minion.pendingAnimation === animation ||
      (minion.currentAnimation === animation && minion.body.autoPlay)
    ))
  ) {
    return;
  }

  minion.body.autoPlay = false;
  minion.body.animation = undefined;
  minion.currentAnimation = null;
  minion.pendingAnimation = animation;
  minion.pendingAnimationLoop = loop;
}

function updateMinionAnimation(minion) {
  if (minion.pendingAnimation === null) {
    return;
  }

  minion.body.animation = minion.pendingAnimation;
  minion.body.loop = minion.pendingAnimationLoop;
  minion.body.autoPlay = true;
  minion.currentAnimation = minion.pendingAnimation;
  minion.pendingAnimation = null;
}

function playMeleeAttackAnimation(minion) {
  if (minion.kind === "melee") {
    setMinionAnimation(minion, MINION_MELEE_ATTACK_ANIMATION, false, true);
  }
}

async function fireRangedProjectile(minion, targetType, target, damage, targetTeam) {
  if (!running || !runtimeNodes) {
    return;
  }

  const projectile = game.createNode("geometry");
  projectile.name = `${minion.team} Ranged Projectile`;
  projectile.enabled = true;
  projectile.geometryType = "sphere";
  projectile.color = minion.team === "blue" ? "#75b5d5" : "#db827a";
  projectile.size = [0.24, 0.24, 0.24];
  projectile.roughness = 0.45;
  const sourcePosition = readPosition(minion.node);
  projectile.position = [sourcePosition[0], sourcePosition[1] + 0.55, sourcePosition[2]];
  await runtimeNodes.addChild(projectile);

  if (!running) {
    return;
  }

  projectiles.push({
    node: projectile,
    targetType,
    target,
    targetTeam,
    damage
  });
}

function launchRangedProjectile(minion, targetType, target, damage, targetTeam) {
  fireRangedProjectile(minion, targetType, target, damage, targetTeam).catch((error) => {
    if (!running) {
      return;
    }
    throw error;
  });
}

function getProjectileTargetNode(projectile) {
  if (projectile.targetType === "minion") {
    return projectile.target.health > 0 ? projectile.target.node : null;
  }
  if (projectile.targetType === "player") {
    return respawnClock === 0 && !gameOver ? projectile.target : null;
  }
  if (projectile.targetType === "tower") {
    return projectile.target.health > 0 ? projectile.target.node : null;
  }
  if (projectile.targetType === "core") {
    if (gameOver) {
      return null;
    }
    return projectile.targetTeam === "blue" ? friendlyCore : enemyCore;
  }
  return null;
}

function applyProjectileDamage(projectile) {
  if (projectile.targetType === "minion") {
    const target = projectile.target;
    if (target.health > 0) {
      target.health = Math.max(0, target.health - projectile.damage);
      updateHealthFill(target.healthFill, target.health, target.maxHealth);
    }
  } else if (projectile.targetType === "player") {
    damagePlayer(projectile.damage);
  } else if (projectile.targetType === "tower") {
    damageTower(projectile.target, projectile.damage);
  } else if (projectile.targetType === "core") {
    setBaseHealth(projectile.targetTeam, projectile.damage);
  }
}

function attackWithMinion(minion, targetType, target, damage, targetTeam) {
  if (minion.kind === "ranged") {
    launchRangedProjectile(minion, targetType, target, damage, targetTeam);
    return;
  }

  playMeleeAttackAnimation(minion);
  applyProjectileDamage({ targetType, target, targetTeam, damage });
}

function updateProjectiles(deltaSeconds) {
  for (let index = projectiles.length - 1; index >= 0; index -= 1) {
    const projectile = projectiles[index];
    const targetNode = getProjectileTargetNode(projectile);
    if (!targetNode) {
      projectile.node.enabled = false;
      projectiles.splice(index, 1);
      continue;
    }

    const position = readPosition(projectile.node);
    const targetPosition = readPosition(targetNode);
    targetPosition[1] += 0.55;
    const deltaX = targetPosition[0] - position[0];
    const deltaY = targetPosition[1] - position[1];
    const deltaZ = targetPosition[2] - position[2];
    const distance = Math.hypot(deltaX, deltaY, deltaZ);
    const step = 12 * deltaSeconds;
    if (distance <= step + 0.5) {
      applyProjectileDamage(projectile);
      projectile.node.enabled = false;
      projectiles.splice(index, 1);
      continue;
    }

    projectile.node.position = [
      position[0] + (deltaX / distance) * step,
      position[1] + (deltaY / distance) * step,
      position[2] + (deltaZ / distance) * step
    ];
  }
}

function attack() {
  setPlayerAnimation(PLAYER_ATTACK_ANIMATION, false, true);
  attackCooldown = SETTINGS.playerAttackCooldown;
  const playerPosition = readPosition(player);
  let target = null;
  let targetDistance = SETTINGS.playerAttackRange;

  for (const candidate of minions) {
    if (candidate.team !== "red" || candidate.health <= 0) {
      continue;
    }

    const candidatePosition = readPosition(candidate.node);
    const distance = distanceOnGround(playerPosition, candidatePosition);
    if (distance < targetDistance && isTargetInFront(candidatePosition, SETTINGS.playerAttackRange)) {
      target = candidate;
      targetDistance = distance;
    }
  }

  if (target) {
    target.health = Math.max(0, target.health - SETTINGS.playerAttackDamage);
    updateHealthFill(target.healthFill, target.health, target.maxHealth);
    return;
  }

  const enemyTower = towers.find((tower) => tower.team === "red" && tower.health > 0);
  if (
    enemyTower &&
    isTargetInFront(readPosition(enemyTower.node), SETTINGS.playerAttackRange + 0.8)
  ) {
    damageTower(enemyTower, SETTINGS.playerAttackDamage);
    return;
  }

  if (isTargetInFront(readPosition(enemyCore), SETTINGS.playerAttackRange + 0.8)) {
    setBaseHealth("red", SETTINGS.playerAttackDamage);
  }
}

function updateTowers(deltaSeconds) {
  if (gameOver) {
    for (const tower of towers) {
      tower.ray.enabled = false;
    }
    return;
  }

  for (const tower of towers) {
    if (tower.health <= 0) {
      tower.ray.enabled = false;
      continue;
    }

    const target = findTowerTarget(tower);
    if (!target) {
      tower.ray.enabled = false;
      continue;
    }

    updateTowerRay(tower, target);
    const damage = SETTINGS.towerDamagePerSecond * deltaSeconds;
    if (target.type === "player") {
      damagePlayer(damage);
      if (respawnClock > 0 || gameOver) {
        tower.ray.enabled = false;
      }
    } else {
      target.minion.health = Math.max(0, target.minion.health - damage);
      updateHealthFill(
        target.minion.healthFill,
        target.minion.health,
        target.minion.maxHealth
      );
      if (target.minion.health === 0) {
        tower.ray.enabled = false;
      }
    }
  }
}

function copyTemplateProperties(source, target) {
  for (const property of [
    "enabled",
    "physicsType",
    "mass",
    "lockRotation",
    "renderOrder",
    "position",
    "rotation",
    "scale"
  ]) {
    const value = source[property];
    if (value !== undefined) {
      target[property] = Array.isArray(value) ? [...value] : value;
    }
  }

  if (source.type === "geometry") {
    target.geometryType = source.geometryType;
    target.color = source.color;
    target.size = [...source.size];
    target.roughness = source.roughness;
    target.metalness = source.metalness;
  } else if (source.type === "collider") {
    target.shape = source.shape;
    target.size = [...source.size];
    target.friction = source.friction;
    target.restitution = source.restitution;
    target.isSensor = source.isSensor;
  } else if (source.type === "model") {
    for (const property of [
      "modelPartIndex",
      "animation",
      "autoPlay",
      "loop",
      "material"
    ]) {
      const value = source[property];
      if (value !== undefined) {
        target[property] = property === "material" ? { ...value } : value;
      }
    }
  }
}

async function cloneTemplateTree(
  source,
  parent,
  templateName,
  cloneName,
  clonedNodes,
  isRoot = false,
  modelTint = null
) {
  if (!running) {
    return null;
  }

  const modelAssetId = source.type === "model" ? source.assetId : undefined;

  const clone = game.createNode(source.type);
  if (modelAssetId) {
    clone.assetId = modelAssetId;
  }
  const suffix = isRoot
    ? ""
    : source.name.startsWith(`${templateName} `)
      ? source.name.slice(templateName.length)
      : ` ${source.name}`;
  clone.name = isRoot ? cloneName : `${cloneName}${suffix}`;
  copyTemplateProperties(source, clone);
  if (
    modelTint &&
    source.type === "model" &&
    source.id === modelTint.sourceId
  ) {
    clone.material = { ...(source.material || {}), baseColor: modelTint.color };
  }
  clone.enabled = source.type === "model" ? false : source.enabled !== false;

  clonedNodes[source.name] = clone;
  clonedNodes[source.id] = clone;
  await parent.addChild(clone);
  if (!running) {
    return clone;
  }
  for (const child of source.children) {
    if (!running) {
      break;
    }
    await cloneTemplateTree(
      child,
      clone,
      templateName,
      cloneName,
      clonedNodes,
      false,
      modelTint
    );
  }
  return clone;
}

function findTemplateDescendant(root, predicate) {
  for (const child of root.children) {
    if (predicate(child)) {
      return child;
    }

    const descendant = findTemplateDescendant(child, predicate);
    if (descendant) {
      return descendant;
    }
  }
  return null;
}

function remapClonedAnimations(source, clonedNodes) {
  if (source.type === "animation" && source.animation) {
    const clonedAnimation = clonedNodes[source.id];
    const animation = JSON.parse(JSON.stringify(source.animation));
    for (const snapshot of animation.snapshots || []) {
      const transforms = {};
      for (const [sourceId, transform] of Object.entries(snapshot.transforms || {})) {
        const clonedTarget = clonedNodes[sourceId];
        if (clonedTarget) {
          if (transform.material) {
            for (const property of Object.keys(transform.material)) {
              if (transform.material[property] === null) {
                delete transform.material[property];
              }
            }
            if (Object.keys(transform.material).length === 0) {
              delete transform.material;
            }
          }
          transforms[clonedTarget.id] = transform;
        }
      }
      snapshot.transforms = transforms;
    }
    clonedAnimation.animation = animation;
  }

  for (const child of source.children) {
    remapClonedAnimations(child, clonedNodes);
  }
}

async function spawnMinion(team, kind, laneOffset, forwardOffset = 0) {
  if (!running || !runtimeNodes) {
    return;
  }

  const isBlue = team === "blue";
  const templateName = kind === "ranged"
    ? "Ranged Minion Template"
    : "Melee Minion Template";
  const template = kind === "ranged" ? rangedMinionTemplate : meleeMinionTemplate;
  const unitName = `${isBlue ? "Blue" : "Red"} ${kind === "ranged" ? "Ranged" : "Melee"} Minion`;
  const bodyTemplate =
    findTemplateDescendant(template, (child) => child.type === "model") ||
    findTemplateDescendant(
      template,
      (child) => child.name.toLowerCase().includes("body")
    );
  const bodyColor = isBlue ? "#5d9ec2" : "#c77b72";
  const modelTint = bodyTemplate && bodyTemplate.type === "model"
    ? { sourceId: bodyTemplate.id, color: bodyColor }
    : null;
  const clonedNodes = {};
  const unit = await cloneTemplateTree(
    template,
    runtimeNodes,
    templateName,
    unitName,
    clonedNodes,
    true,
    modelTint
  );
  remapClonedAnimations(template, clonedNodes);
  if (!running) {
    return;
  }

  const forwardDirection = isBlue ? -1 : 1;
  const spawnZ = isBlue ? SETTINGS.minionSpawnZ : -SETTINGS.minionSpawnZ;
  unit.position = [
    laneOffset,
    0.1,
    spawnZ + forwardDirection * forwardOffset
  ];
  unit.rotation = [0, isBlue ? 0 : Math.PI, 0];

  const healthTemplate = findTemplateDescendant(
    template,
    (child) => child.name.toLowerCase().includes("health")
  );
  const colliderTemplate = findTemplateDescendant(
    template,
    (child) => child.type === "collider"
  );
  const weaponTemplate = findTemplateDescendant(
    template,
    (child) => child.name.toLowerCase().includes("weapon")
  );
  const body = bodyTemplate && clonedNodes[bodyTemplate.name];
  const healthFill = healthTemplate && clonedNodes[healthTemplate.name];
  const collider = colliderTemplate && clonedNodes[colliderTemplate.name];
  const weapon = weaponTemplate && clonedNodes[weaponTemplate.name];
  if (!body || !healthFill || !collider) {
    throw new Error(`Minion template "${templateName}" is missing required nodes.`);
  }

  const childOffsetX = -healthTemplate.position[0];
  if (Math.abs(childOffsetX) > 0.001) {
    for (const templateChild of template.children) {
      const clonedChild = clonedNodes[templateChild.id];
      if (clonedChild) {
        clonedChild.position = [
          clonedChild.position[0] + childOffsetX,
          clonedChild.position[1],
          clonedChild.position[2]
        ];
      }
    }
  }

  if (body.type === "geometry") {
    body.color = bodyColor;
  }
  healthFill.color = isBlue ? "#75b5d5" : "#db827a";
  healthFill.enabled = true;
  collider.enabled = !isBlue;
  if (weapon) {
    weapon.color = isBlue ? "#75b5d5" : "#db827a";
  }
  if (body.type === "model") {
    body.enabled = bodyTemplate.enabled !== false;
  }

  const profile = MINION_PROFILES[kind];
  minions.push({
    team,
    kind,
    node: unit,
    body,
    walkAnimation: body.type === "model" ? body.animation || null : null,
    currentAnimation: body.type === "model" ? body.animation || null : null,
    pendingAnimation: null,
    pendingAnimationLoop: false,
    healthFill,
    health: profile.maxHealth,
    maxHealth: profile.maxHealth,
    damage: profile.damage,
    playerDamage: profile.playerDamage,
    attackRange: profile.attackRange,
    playerRange: profile.playerRange,
    towerRange: profile.towerRange,
    coreRange: profile.coreRange,
    coreDamage: profile.coreDamage,
    attackCooldown: profile.attackCooldown,
    attackClock: 0
  });
}

async function spawnWave(team) {
  if (!running) {
    return;
  }

  const livingCount = minions.filter((minion) => minion.team === team && minion.health > 0).length;
  const availableSlots = SETTINGS.maxMinionsPerTeam - livingCount;
  if (availableSlots < SETTINGS.minionsPerWave) {
    return;
  }

  for (let index = 0; index < SETTINGS.minionsPerWave; index += 1) {
    if (!running) {
      return;
    }
    const formation = MINION_WAVE_FORMATION[index];
    await spawnMinion(
      team,
      formation.kind,
      formation.laneOffset,
      formation.forwardOffset
    );
  }
}

function requestWaveSpawn() {
  if (!running || waveSpawnInProgress || gameOver) {
    return;
  }

  waveSpawnInProgress = true;
  const spawnTeamWave = (team) => spawnWave(team).then(
    () => ({ success: true }),
    (error) => ({ success: false, error })
  );
  Promise.all([spawnTeamWave("blue"), spawnTeamWave("red")]).then((results) => {
    waveSpawnInProgress = false;
    const failedWave = results.find((result) => !result.success);
    if (failedWave && running) {
      throw failedWave.error;
    }
  });
}

function updateMinions(deltaSeconds) {
  for (const minion of minions) {
    if (gameOver) {
      break;
    }
    if (minion.health <= 0) {
      continue;
    }

    updateMinionAnimation(minion);
    minion.attackClock = Math.max(0, minion.attackClock - deltaSeconds);
    const position = readPosition(minion.node);
    const enemy = findEnemyMinion(minion.team, position, minion.attackRange);
    if (enemy) {
      if (minion.attackClock === 0) {
        attackWithMinion(minion, "minion", enemy, minion.damage);
        minion.attackClock = minion.attackCooldown;
      }
      continue;
    }

    if (minion.team === "red" && respawnClock === 0 && !gameOver) {
      const playerPosition = readPosition(player);
      if (distanceOnGround(position, playerPosition) <= minion.playerRange) {
        if (minion.attackClock === 0) {
          attackWithMinion(minion, "player", player, minion.playerDamage);
          minion.attackClock = minion.attackCooldown;
        }
        continue;
      }
    }

    const targetTower = findEnemyTower(minion.team);
    if (
      targetTower &&
      distanceOnGround(position, readPosition(targetTower.node)) <= minion.towerRange
    ) {
      if (minion.attackClock === 0) {
        attackWithMinion(minion, "tower", targetTower, minion.damage);
        minion.attackClock = minion.attackCooldown;
      }
      continue;
    }

    const targetCore = minion.team === "blue" ? enemyCore : friendlyCore;
    const targetDistance = distanceOnGround(position, readPosition(targetCore));
    if (targetDistance <= minion.coreRange) {
      if (minion.attackClock === 0) {
        attackWithMinion(
          minion,
          "core",
          targetCore,
          minion.coreDamage,
          minion.team === "blue" ? "red" : "blue"
        );
        minion.attackClock = minion.attackCooldown;
      }
      continue;
    }

    if (
      minion.kind !== "melee" ||
      minion.currentAnimation !== MINION_MELEE_ATTACK_ANIMATION ||
      minion.attackClock === 0
    ) {
      setMinionAnimation(minion, minion.walkAnimation, true);
    }
    const direction = minion.team === "blue" ? -1 : 1;
    minion.node.position = [
      position[0],
      position[1],
      position[2] + direction * SETTINGS.minionSpeed * deltaSeconds
    ];
    minion.node.rotation = [0, minion.team === "blue" ? 0 : Math.PI, 0];
  }

  for (let index = minions.length - 1; index >= 0; index -= 1) {
    if (minions[index].health > 0) {
      continue;
    }
    const [removed] = minions.splice(index, 1);
    removed.node.enabled = false;
  }
}

function updatePlayer(deltaSeconds) {
  if (pendingPlayerAnimation !== null) {
    if (respawnClock === 0 && !gameOver) {
      playerModel.animation = pendingPlayerAnimation;
      playerModel.loop = pendingPlayerAnimationLoop;
      playerModel.autoPlay = true;
      currentPlayerAnimation = pendingPlayerAnimation;
    }
    pendingPlayerAnimation = null;
  }

  if (respawnClock > 0) {
    respawnClock = Math.max(0, respawnClock - deltaSeconds);
    if (respawnClock === 0 && !gameOver) {
      playerHealth = SETTINGS.playerMaxHealth;
      player.position[0] = 0;
      player.position[1] = playerGroundY;
      player.position[2] = SETTINGS.playerSpawnZ;
      player.enabled = true;
      updateHealthFill(playerHealthFill, playerHealth, SETTINGS.playerMaxHealth);
    }
    return;
  }

  if (gameOver) {
    return;
  }

  if (isJumping) {
    player.position[1] += jumpVelocity * deltaSeconds;
    jumpVelocity -= SETTINGS.playerJumpGravity * deltaSeconds;
    if (player.position[1] <= playerGroundY) {
      player.position[1] = playerGroundY;
      jumpVelocity = 0;
      isJumping = false;
      if (
        currentPlayerAnimation === PLAYER_JUMP_ANIMATION ||
        pendingPlayerAnimation === PLAYER_JUMP_ANIMATION
      ) {
        playerModel.autoPlay = false;
        playerModel.animation = undefined;
        playerModel.loop = false;
        currentPlayerAnimation = null;
        pendingPlayerAnimation = null;
      }
    }
  }

  const horizontal = (heldKeys.has("d") ? 1 : 0) - (heldKeys.has("a") ? 1 : 0);
  const forward = (heldKeys.has("w") ? 1 : 0) - (heldKeys.has("s") ? 1 : 0);
  const magnitude = Math.hypot(horizontal, forward);
  if (!isJumping && magnitude > 0) {
    if (attackCooldown === 0) {
      setPlayerAnimation(PLAYER_RUN_ANIMATION, true);
    }
  } else if (!isJumping && (
    currentPlayerAnimation === PLAYER_RUN_ANIMATION ||
    pendingPlayerAnimation === PLAYER_RUN_ANIMATION
  )) {
    playerModel.autoPlay = false;
    playerModel.animation = undefined;
    playerModel.loop = false;
    currentPlayerAnimation = null;
    pendingPlayerAnimation = null;
  }

  if (magnitude > 0) {
    const moveX = (horizontal * Math.cos(aimYaw) - forward * Math.sin(aimYaw)) / magnitude;
    const moveZ = (-horizontal * Math.sin(aimYaw) - forward * Math.cos(aimYaw)) / magnitude;
    player.position[0] += moveX * SETTINGS.playerSpeed * deltaSeconds;
    player.position[2] += moveZ * SETTINGS.playerSpeed * deltaSeconds;
    player.position[0] = clamp(player.position[0], -3.6, 3.6);
    player.position[2] = clamp(
      player.position[2],
      -SETTINGS.playerLaneLimit,
      SETTINGS.playerLaneLimit
    );
  }

  const facingYaw = forward < 0 ? aimYaw + Math.PI : aimYaw;
  player.rotation = [0, facingYaw, 0];
  if (attackQueued && attackCooldown === 0) {
    attackQueued = false;
    attack();
  }
}

game.input.on("pressed", (event) => {
  if (!running) {
    return;
  }
  const control = String(event.control).toLowerCase();
  const movementKey = movementKeyFromEvent(event);
  if (movementKey) {
    heldKeys.add(movementKey);
  }
  if (control === "primary") {
    attackQueued = true;
  }
  if (control === "space" && running && respawnClock === 0 && !gameOver && !isJumping) {
    isJumping = true;
    jumpVelocity = SETTINGS.playerJumpSpeed;
    setPlayerAnimation(PLAYER_JUMP_ANIMATION, false, true);
  }
});

game.input.on("released", (event) => {
  if (!running) {
    return;
  }
  const movementKey = movementKeyFromEvent(event);
  if (movementKey) {
    heldKeys.delete(movementKey);
  }
});

game.pointer.onMove(({ deltaX, deltaY }) => {
  if (!running) {
    return;
  }
  if (Number.isFinite(deltaX)) {
    orbitYaw -= deltaX * SETTINGS.cameraOrbitSensitivity;
  }
  if (Number.isFinite(deltaY)) {
    orbitPitch = clamp(
      orbitPitch + deltaY * SETTINGS.cameraOrbitSensitivity,
      SETTINGS.cameraMinElevation,
      SETTINGS.cameraMaxElevation
    );
  }
  aimYaw = orbitYaw;
  updateOrbitCamera();
});

game.onStart(async () => {
  player = requireNode("Player Hero");
  playerGroundY = player.position[1];
  jumpVelocity = 0;
  isJumping = false;
  playerModel = requireNode("Player Model");
  meleeMinionTemplate = requireNode("Melee Minion Template");
  rangedMinionTemplate = requireNode("Ranged Minion Template");
  meleeMinionTemplate.position[1] = -100;
  rangedMinionTemplate.position[1] = -100;
  playerHealthFill = requireNode("Player Health Fill");
  camera = requireNode("Camera");
  camera.active = true;
  camera.orbitControls = false;
  const cameraPosition = readPosition(camera);
  const playerPosition = readPosition(player);
  const cameraOffset = [
    cameraPosition[0] - playerPosition[0],
    cameraPosition[1] - playerPosition[1],
    cameraPosition[2] - playerPosition[2]
  ];
  orbitDistance = Math.hypot(
    cameraOffset[0],
    cameraOffset[1],
    cameraOffset[2]
  );
  orbitYaw = Math.atan2(cameraOffset[0], cameraOffset[2]);
  orbitPitch = clamp(
    Math.atan2(
      cameraOffset[1],
      Math.hypot(cameraOffset[0], cameraOffset[2])
    ),
    SETTINGS.cameraMinElevation,
    SETTINGS.cameraMaxElevation
  );
  aimYaw = orbitYaw;
  player.rotation = [0, aimYaw, 0];
  updateOrbitCamera();
  const hud = scene.getNode("HUD");
  if (hud) {
    hud.enabled = false;
  }
  friendlyCore = requireNode("Friendly Core");
  friendlyCoreHealthFill = requireNode("Friendly Core Health Fill");
  friendlyCoreBody = requireNode("Friendly Core Body");
  enemyCore = requireNode("Enemy Core");
  enemyCoreHealthFill = requireNode("Enemy Core Health Fill");
  enemyCoreBody = requireNode("Enemy Core Body");

  playerHealth = SETTINGS.playerMaxHealth;
  lives = SETTINGS.playerLives;
  friendlyCoreHealth = SETTINGS.coreMaxHealth;
  enemyCoreHealth = SETTINGS.coreMaxHealth;
  currentPlayerAnimation = null;
  pendingPlayerAnimation = null;
  pendingPlayerAnimationLoop = false;
  playerModel.animation = PLAYER_ATTACK_ANIMATION;
  playerModel.autoPlay = false;
  playerModel.loop = false;
  attackCooldown = 0;
  attackQueued = false;
  waveClock = SETTINGS.minionWaveInterval;
  respawnClock = 0;
  gameOver = false;
  waveSpawnInProgress = false;
  heldKeys.clear();
  running = true;

  player.enabled = true;
  playerHealthFill.enabled = true;
  friendlyCoreHealthFill.enabled = true;
  enemyCoreHealthFill.enabled = true;
  updateHealthFill(playerHealthFill, playerHealth, SETTINGS.playerMaxHealth);
  updateHealthFill(friendlyCoreHealthFill, friendlyCoreHealth, SETTINGS.coreMaxHealth);
  updateHealthFill(enemyCoreHealthFill, enemyCoreHealth, SETTINGS.coreMaxHealth);
  friendlyCoreBody.color = "#759cb0";
  enemyCoreBody.color = "#b7817e";
  runtimeNodes = game.createNode("group");
  runtimeNodes.name = "Runtime Game Objects";
  await scene.addChild(runtimeNodes);
  if (!running) {
    return;
  }
  await initializeTowers();
  if (running) {
    requestWaveSpawn();
  }
});

game.onUpdate(({ deltaSeconds }) => {
  if (!running) {
    return;
  }

  const delta = clamp(deltaSeconds, 0, 0.05);
  attackCooldown = Math.max(0, attackCooldown - delta);
  updatePlayer(delta);
  updateOrbitCamera();
  updateTowers(delta);

  waveClock -= delta;
  if (waveClock <= 0 && !gameOver) {
    waveClock = SETTINGS.minionWaveInterval;
    requestWaveSpawn();
  }

  updateMinions(delta);
  updateProjectiles(delta);

});

game.onStop(() => {
  running = false;
  heldKeys.clear();
  waveSpawnInProgress = false;
  minions.length = 0;
  towers.length = 0;
  projectiles.length = 0;
  runtimeNodes = null;
});
