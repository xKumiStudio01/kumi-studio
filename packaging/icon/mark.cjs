// The Kumi Studio mark, as a drawing in words (SVG): a lone star cut in two, on a blue-grey
// tile. The two halves are the pair in the name ("kumi": a pair, a team) and the cut is what an
// editor does. THIS FILE IS THE ONE PLACE THE MARK IS DRAWN: the program's icon, the picture on
// the start screen and the name picture at the top of the guide are all made from it by
// make-icon.cjs. Change the drawing here, run that script, and look at what it wrote.
//
// `size` is the number of pixels the mark will be shown at. A small icon is drawn plainer (no
// edge line, a larger star, a wider cut), because a cut one pixel wide disappears at 16 pixels.
const LIGHT = '#e9f2fc'
const BLUE = '#85b7eb'
const TILE_TOP = '#2b3a55'
const TILE_BOTTOM = '#161d29'
const TILE_EDGE = '#42547a'

const pts = (list, dx, dy) => list.map(([x, y]) => `${(x + dx).toFixed(2)},${(y + dy).toFixed(2)}`).join(' ')

// the ten corners of a five-pointed star around 0,0, the top point first, clockwise
function star(R, r) {
  const out = []
  for (let i = 0; i < 10; i++) {
    const a = ((-90 + i * 36) * Math.PI) / 180
    const rad = i % 2 ? r : R
    out.push([rad * Math.cos(a), rad * Math.sin(a)])
  }
  return out
}

function markSvg(size = 256) {
  const small = size <= 32
  const R = small ? 98 : 90
  const gap = small ? 9 : size <= 64 ? 7 : 5
  const s = star(R, R * 0.43)
  const cx = 128
  const cy = 128 + R * 0.095 // a star's points sit low: lift it so it looks centred
  const left = [s[0], s[9], s[8], s[7], s[6], s[5]]
  const right = [s[0], s[1], s[2], s[3], s[4], s[5]]
  const tile = small
    ? `<rect x="4" y="4" width="248" height="248" rx="50" fill="url(#tile)"/>`
    : `<rect x="8" y="8" width="240" height="240" rx="54" fill="url(#tile)" stroke="${TILE_EDGE}" stroke-width="3"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 256 256">
<defs><linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TILE_TOP}"/><stop offset="1" stop-color="${TILE_BOTTOM}"/></linearGradient></defs>
${tile}
<polygon points="${pts(left, cx - gap, cy)}" fill="${LIGHT}"/>
<polygon points="${pts(right, cx + gap, cy)}" fill="${BLUE}"/>
</svg>
`
}

module.exports = { markSvg }
