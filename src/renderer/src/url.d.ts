// A file brought in as the address it ends up at (import x from './file.js?url'): used for the
// compressor's audio-thread program, which the browser has to load by address.
declare module '*?url' {
  const url: string
  export default url
}
declare module '*?url&no-inline' {
  const url: string
  export default url
}
