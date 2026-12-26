// node clips.mjs <file.glb>: prints the clip names, comma separated
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const d = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(process.argv[2]);
console.log(d.getRoot().listAnimations().map(a => a.getName()).join(','));
