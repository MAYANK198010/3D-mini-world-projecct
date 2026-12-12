/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateRoomCode,
  MAX_INPUT_BATCH_SIZE,
  quantizePos,
  quantizeYaw,
  sanitizeRoomCode,
  sanitizeUsername,
  validateInputBatch,
} from '../src/shared/protocol';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../src/shared/grid';
import { isOriginAllowed, loadServerConfig } from '../server/config';
import { resolveMultiplayerEndpoints } from '../src/game/multiplayerClient';

test('Username and room code sanitization removes HTML/control chars and clamps length', () => {
  assert.equal(sanitizeUsername('<script>alert(1)</script>Ace_99'), 'scriptalert1script');
  assert.equal(sanitizeUsername('   ', 1000), 'Player_2000');
  assert.equal(sanitizeRoomCode('ab-12!cd'), 'AB12CD');
  assert.equal(generateRoomCode().length, 6);
});

test('Input batch validation rejects NaN, protocol mismatch, and oversized payloads', () => {
  const valid = validateInputBatch({
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    inputs: [{ seq: 1, clientTick: 1, moveX: 0.5, moveZ: -1, yaw: 1.2, flags: 1 }],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.batch.inputs.length, 1);
  }

  assert.equal(
    validateInputBatch({
      protocolVersion: PROTOCOL_VERSION + 99,
      worldVersion: WORLD_VERSION,
      inputs: [{ seq: 1, clientTick: 1, moveX: 0, moveZ: 0, yaw: 0, flags: 0 }],
    }).ok,
    false
  );

  assert.equal(
    validateInputBatch({
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      inputs: [{ seq: 1, clientTick: 1, moveX: Number.NaN, moveZ: 0, yaw: 0, flags: 0 }],
    }).ok,
    false
  );

  const tooMany = Array.from({ length: MAX_INPUT_BATCH_SIZE + 5 }, (_, i) => ({
    seq: i + 1,
    clientTick: i + 1,
    moveX: 0,
    moveZ: 1,
    yaw: 0,
    flags: 0,
  }));
  assert.equal(
    validateInputBatch({
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      inputs: tooMany,
    }).ok,
    false
  );
});

test('Origin allowlist enforces configured production origins and Render Free defaults', () => {
  const defaultConfig = loadServerConfig();
  assert.equal(defaultConfig.maxGlobalConnections, 8);
  assert.equal(defaultConfig.maxRooms, 2);
  assert.equal(defaultConfig.defaultMaxPlayersPerRoom, 4);
  assert.equal(defaultConfig.hardMaxPlayersPerRoom, 4);

  const prodConfig = {
    ...defaultConfig,
    nodeEnv: 'production' as const,
    allowedOrigins: ['https://vgrand.uiapp.in'],
  };
  assert.equal(isOriginAllowed('https://vgrand.uiapp.in', prodConfig), true);
  assert.equal(isOriginAllowed('https://vgrand.uiapp.in/', prodConfig), true);
  assert.equal(isOriginAllowed('https://evil.example.com', prodConfig), false);
  assert.equal(isOriginAllowed('https://unrelated-app.run.app', prodConfig), false);
  assert.equal(isOriginAllowed(undefined, prodConfig), true);

  // Quantization helpers preserve finite precision
  assert.equal(quantizePos(12.3456), 12.35);
  assert.equal(quantizeYaw(1.23456), 1.235);
});

test('resolveMultiplayerEndpoints keeps GitHub Pages frontend-only safe when VITE_MULTIPLAYER_WS_URL is unset', () => {
  const ghPages = resolveMultiplayerEndpoints({
    envWsUrl: '',
    protocol: 'https:',
    host: 'vgrand.uiapp.in',
    hostname: 'vgrand.uiapp.in',
  });
  assert.equal(ghPages.configured, false);
  assert.equal(ghPages.wsUrl, '');
  assert.equal(ghPages.httpUrl, '');

  const localDev = resolveMultiplayerEndpoints({
    envWsUrl: '',
    protocol: 'http:',
    host: 'localhost:3000',
    hostname: 'localhost',
  });
  assert.equal(localDev.configured, true);
  assert.equal(localDev.wsUrl, 'ws://localhost:3000');
  assert.equal(localDev.httpUrl, 'http://localhost:3000');

  const prodConfigured = resolveMultiplayerEndpoints({
    envWsUrl: 'wss://mp.vgrand.uiapp.in/',
    protocol: 'https:',
    host: 'vgrand.uiapp.in',
    hostname: 'vgrand.uiapp.in',
  });
  assert.equal(prodConfigured.configured, true);
  assert.equal(prodConfigured.wsUrl, 'wss://mp.vgrand.uiapp.in');
  assert.equal(prodConfigured.httpUrl, 'https://mp.vgrand.uiapp.in');
});

