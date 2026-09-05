import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const powerGridOutputDir = join(workspaceRoot, 'public', 'data', 'powergrid', 'case30');

const defaultOctave = process.platform === 'win32'
  ? 'C:\\Program Files\\GNU Octave\\Octave-7.1.0\\mingw64\\bin\\octave-cli.exe'
  : 'octave-cli';

export function powerGridPaths() {
  return {
    octavePath: process.env.MINEVIS_OCTAVE_PATH || defaultOctave,
    matpowerPath: resolve(process.env.MINEVIS_MATPOWER_PATH
      || join(workspaceRoot, 'local-data', 'powergrid', 'matpower8.1')),
    casePath: resolve(process.env.MINEVIS_POWERGRID_CASE_PATH
      || join(workspaceRoot, 'local-data', 'powergrid', 'cases', 'case30.m')),
    adapterDir: join(workspaceRoot, 'scripts', 'powergrid')
  };
}

export async function assertReadable(path, label) {
  try {
    await access(path, constants.R_OK);
  } catch {
    throw new Error(label + ' is not readable: ' + path);
  }
}

export async function sourceHash(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

function octaveString(value) {
  return "'" + String(value).replace(/\\/g, '/').replace(/'/g, "''") + "'";
}

export async function invokeMatpower(command, outputPath, {
  loadScale = null,
  outageRow = null,
  executionMode = 'live',
  timeout = 120000
} = {}) {
  const paths = powerGridPaths();
  await Promise.all([
    assertReadable(paths.matpowerPath, 'MATPOWER path'),
    assertReadable(paths.casePath, 'MATPOWER case'),
    assertReadable(join(paths.adapterDir, 'MATPOWERCaseAdapter.m'), 'MATPOWERCaseAdapter')
  ]);
  const caseHash = await sourceHash(paths.casePath);
  const args = [
    octaveString(command),
    octaveString(paths.matpowerPath),
    octaveString(paths.casePath),
    octaveString(resolve(outputPath)),
    octaveString(caseHash)
  ];
  if (loadScale != null) args.push(String(Number(loadScale)));
  if (outageRow != null) args.push(String(Number(outageRow)));
  if (loadScale != null) args.push(octaveString(executionMode));
  const expression = 'addpath(' + octaveString(paths.adapterDir) + '); MATPOWERCaseAdapter(' + args.join(',') + ');';
  await new Promise((resolvePromise, reject) => {
    execFile(paths.octavePath, ['--quiet', '--eval', expression], {
      cwd: workspaceRoot,
      timeout,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error('MATPOWER adapter failed: ' + (stderr || stdout || error.message)));
        return;
      }
      resolvePromise();
    });
  });
  return { caseHash, paths };
}

export function deterministicLayout(network) {
  const buses = [...(network.buses || [])].sort((a, b) => Number(a.busNumber) - Number(b.busNumber));
  const branches = network.branches || [];
  const positions = new Map();
  const count = Math.max(1, buses.length);
  buses.forEach((bus, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    positions.set(bus.id, { x: Math.cos(angle) * 360, y: Math.sin(angle) * 270 });
  });
  for (let iteration = 0; iteration < 480; iteration += 1) {
    const cooling = 1 - iteration / 480;
    const forces = new Map(buses.map((bus) => [bus.id, { x: 0, y: 0 }]));
    for (let left = 0; left < buses.length; left += 1) {
      for (let right = left + 1; right < buses.length; right += 1) {
        const a = positions.get(buses[left].id);
        const b = positions.get(buses[right].id);
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const distance2 = Math.max(100, dx * dx + dy * dy);
        const strength = 7600 / distance2;
        const distance = Math.sqrt(distance2);
        dx /= distance;
        dy /= distance;
        forces.get(buses[left].id).x += dx * strength;
        forces.get(buses[left].id).y += dy * strength;
        forces.get(buses[right].id).x -= dx * strength;
        forces.get(buses[right].id).y -= dy * strength;
      }
    }
    branches.forEach((branch) => {
      const a = positions.get(branch.fromBusId);
      const b = positions.get(branch.toBusId);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const strength = (distance - 115) * 0.012;
      forces.get(branch.fromBusId).x += (dx / distance) * strength;
      forces.get(branch.fromBusId).y += (dy / distance) * strength;
      forces.get(branch.toBusId).x -= (dx / distance) * strength;
      forces.get(branch.toBusId).y -= (dy / distance) * strength;
    });
    buses.forEach((bus) => {
      const point = positions.get(bus.id);
      const force = forces.get(bus.id);
      point.x += Math.max(-8, Math.min(8, force.x)) * cooling;
      point.y += Math.max(-8, Math.min(8, force.y)) * cooling;
      point.x *= 0.999;
      point.y *= 0.999;
    });
  }
  const values = [...positions.values()];
  return {
    schemaVersion: 1,
    caseId: network.caseId,
    caseHash: network.caseHash,
    algorithm: 'minevis-seeded-force',
    algorithmVersion: 1,
    bounds: {
      minX: Math.min(...values.map((point) => point.x)),
      maxX: Math.max(...values.map((point) => point.x)),
      minY: Math.min(...values.map((point) => point.y)),
      maxY: Math.max(...values.map((point) => point.y))
    },
    positions: Object.fromEntries([...positions].map(([id, point]) => [
      id, { x: Number(point.x.toFixed(3)), y: Number(point.y.toFixed(3)) }
    ]))
  };
}
