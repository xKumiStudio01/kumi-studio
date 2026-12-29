// three.js comes without type descriptions of its own (they are a separate package, which this
// project does not download). Everything imported from it is therefore untyped: scene3d.ts is the
// only file that imports it, and scene-test draws with it and reads the pixels.
declare module 'three'
