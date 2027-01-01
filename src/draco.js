import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { LITE } from './phoneMem.js';

// Unpacks the models. Every loader used to have one of its own, and each keeps up to four workers with their own memory: 28 of them.
// A phone gets one with two workers for everybody.
let one = null;
const make = () => new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/');
export const draco = () => (LITE ? one ??= make().setWorkerLimit(2) : make());
