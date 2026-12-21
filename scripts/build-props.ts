/**
 * Packs the models from scripts/art/*.py into client/src/assets/props.glb:
 *
 *   npx tsx scripts/build-props.ts <models.glb> [more.glb ...]
 *
 * Each model also gets a lighter copy, <name>_far, for props that stand well away from the course.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, meshopt, prune, simplifyPrimitive, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/src/assets/props.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const doc = new Document();
const scene = doc.createScene();
for (const file of process.argv.slice(2)) {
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
for (const node of scene.listChildren()) {
  const mesh = node.getMesh()!;
  const far = doc.createMesh(`${node.getName()}_far`);
  for (const p of mesh.listPrimitives()) {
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
await prune()(doc);
await meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 13, quantizeNormal: 10, quantizeColor: 8 })(doc);
await io.write(out, doc);
console.log(
  `${scene.listChildren().length / 2} models, ${full} triangles (${light} in the light copies), ${Math.round(fs.statSync(out).size / 1024)} KB`,
);
