/**
 * Packs the models from scripts/art/*.py into client/src/assets/props.glb:
 *
 *   npx tsx scripts/build-props.ts <leaves.png> <models.glb> [more.glb ...]
 *
 * Each model also gets a lighter copy, <name>_far, for props that stand well away from the course.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  mergeDocuments,
  meshopt,
  prune,
  simplifyPrimitive,
  unpartition,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/src/assets/props.glb');
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const doc = new Document();
const scene = doc.createScene();
const [sheet, ...files] = process.argv.slice(2);
// (exact: keeps the leaf tone that runs on under the see-through part.)
await sharp(sheet)
  .webp({ quality: 90, alphaQuality: 95, exact: true })
  .toFile(path.join(path.dirname(out), 'leaves.webp'));
for (const file of files) {
  mergeDocuments(doc, await io.read(file));
}
for (const s of doc.getRoot().listScenes()) {
  if (s === scene) continue;
  for (const n of s.listChildren()) scene.addChild(n);
  s.dispose();
}
await unpartition()(doc);
await weld()(doc);
let full = 0,
  light = 0;
const LEAVES = new Set(['leaf', 'needle']);
for (const p of doc
  .getRoot()
  .listMeshes()
  .flatMap((m) => m.listPrimitives()))
  if (!LEAVES.has(p.getMaterial()!.getName())) p.getAttribute('TEXCOORD_0')?.dispose();
for (const node of scene.listChildren()) {
  if (node.getName().startsWith('set_') || /^(cherry|maple|azalea)/.test(node.getName())) continue; // (these only ever stand on the course)
  const far = doc.createMesh(`${node.getName()}_far`);
  // (Leaves hang under their tree as a second piece and can't be thinned out: the game shares them.)
  for (const p of node.getMesh()!.listPrimitives()) {
    const q = p.clone();
    for (const k of p.listSemantics()) q.setAttribute(k, p.getAttribute(k)!.clone());
    q.setIndices(p.getIndices()!.clone());
    full += p.getIndices()!.getCount() / 3;
    simplifyPrimitive(q, { simplifier: MeshoptSimplifier, ratio: 0.22, error: 0.012 });
    light += q.getIndices()!.getCount() / 3;
    far.addPrimitive(q);
  }
  scene.addChild(doc.createNode(`${node.getName()}_far`).setMesh(far).setMatrix(node.getMatrix()));
}
await dedup({ keepUniqueNames: true })(doc);
await prune({ keepAttributes: true })(doc);
await meshopt({
  encoder: MeshoptEncoder,
  level: 'medium',
  quantizePosition: 13,
  quantizeNormal: 10,
  quantizeColor: 8,
})(doc);
await io.write(out, doc);
console.log(
  `${scene.listChildren().filter((n) => !n.getName().endsWith('_far')).length} models, ${full} triangles (${light} in the light copies), ${Math.round(fs.statSync(out).size / 1024)} KB`,
);
