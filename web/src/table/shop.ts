/**
 * The small shop on the first page. It is a real page in a frame of its own, 360 pixels wide,
 * and visitors are allowed to break it.
 */
export const SHOP = { width: 360, height: 600 } as const;

/** The number in this shop belongs to nobody. It is one of those that are kept free for films. */
const NUMBER = '020 7946 0018';

export const shopPage = (base: string): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<base href="${base}">
<title>Dahlia Day, a flower shop</title>
<style>
@font-face { font-family: Young; src: url('./shop/young.woff2') format('woff2'); font-display: swap; }
* { box-sizing: border-box; margin: 0; }
html { overflow: hidden; -webkit-text-size-adjust: 100%; }
body { width: 360px; background: #fff; color: #4b3a41; font: 400 16px/1.45 Atkinson, 'Helvetica Neue', Arial, sans-serif; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
main { height: 600px; padding: 0 16px; }
header { display: flex; justify-content: space-between; align-items: center; height: 56px; }
.name { font: 400 21px/1 Young, Georgia, serif; color: #7d1637; }
.open { font-size: 14px; color: #2b6043; }
.photo { position: relative; height: 178px; overflow: hidden; border-radius: 3px; background: #dde5da; }
.photo img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 40%; }
.words { padding-top: 14px; height: 144px; }
h1 { font: 400 27px/1.14 Young, Georgia, serif; color: #7d1637; letter-spacing: -0.005em; }
.words p { margin-top: 8px; }
.go { display: flex; align-items: center; justify-content: center; width: 186px; min-height: 48px; margin-top: 8px; padding: 0 18px; border: 0; border-radius: 6px; background: #7d1637; color: #fff; font: 700 17px/1 Atkinson, 'Helvetica Neue', Arial, sans-serif; }
.field { margin-top: 14px; }
label { display: block; margin-bottom: 4px; font-weight: 700; font-size: 15px; line-height: 20px; }
input { display: block; width: 100%; height: 44px; padding: 0 12px; border: 1.5px solid #a88b95; border-radius: 6px; background: transparent; font: inherit; }
.call { position: fixed; inset: auto 10px 10px; display: flex; align-items: center; justify-content: center; height: 52px; border-radius: 6px; background: #f3dfe5; color: #7d1637; font-weight: 700; font-size: 17px; text-decoration: none; }
/* The rest of the page. Nobody sees it until somebody has to look for the number. */
.week, .wide, .steps { padding: 30px 58px 0 16px; }
h2 { font: 400 24px/1.15 Young, Georgia, serif; color: #7d1637; }
.bunch { display: grid; grid-template-columns: 104px 1fr; gap: 0 16px; align-items: center; margin-top: 18px; }
.bunch i { grid-row: 1 / 3; height: 104px; border-radius: 3px; background: #dde5da url('./shop/dahlia.webp') var(--at) / 380px; }
.bunch b { align-self: end; }
.wide { margin-top: 38px; padding-bottom: 32px; background: #fbf1f4; }
.wide p { margin-top: 12px; }
.steps p { margin-top: 14px; padding-top: 14px; border-top: 1px solid #e6d3d9; }
footer { display: flex; justify-content: space-between; align-items: end; position: absolute; top: 1970px; left: 0; width: 360px; height: 230px; padding: 0 52px 160px 16px; background: #fff; font-size: 13px; line-height: 20px; }
/* What visitors can do to it. */
.pale h1 { color: #ffb9ca; }
.pale .words p { color: #e6cdd5; }
.small .go { width: auto; min-height: 0; padding: 4px 9px; border-radius: 3px; font-size: 10px; line-height: 12px; }
.lost .call { display: none; }
.words, .photo, .go, .field, .call { cursor: pointer; }
@media (hover: hover) { [data-break]:hover { outline: 2px dashed #dc2430; outline-offset: 5px; } .call[data-break]:hover { outline-offset: -5px; } }
</style>
</head>
<body>
<main>
<header><span class="name">Dahlia Day</span><span class="open">Open until 6</span></header>
<div class="photo" data-break="heavy-pictures"><img src="./shop/dahlia.webp" alt="A large coral dahlia, with cream and dark pink ones around it"></div>
<div class="words" data-break="contrast"><h1>Cut this morning, at your door by noon.</h1><p>Say who they are for. We choose the flowers, wrap them and ring the bell.</p></div>
<button class="go" type="button" tabindex="-1" data-break="tap-small">Order a bouquet</button>
<div class="field" data-break="label"><label for="card">Message on the card</label><input id="card" name="card" type="text" tabindex="-1" autocomplete="off"></div>
</main>
<section class="week"><h2>Cut this week</h2>
<div class="bunch"><i style="--at:44% 44%"></i><b>Coral dahlias</b><span>Ten stems, from £24</span></div>
<div class="bunch"><i style="--at:97% 6%"></i><b>Dark pink</b><span>Twelve stems, from £28</span></div>
<div class="bunch"><i style="--at:94% 88%"></i><b>Cream and white</b><span>Ten stems, from £26</span></div></section>
<section class="wide"><h2>Weddings and big days</h2><p>Tell us the date and the colours. We bring samples to your kitchen table, and on the day we bring everything else.</p></section>
<section class="steps"><h2>How it works</h2><p>Order before ten and we cut the flowers the same morning.</p><p>We write your message on a card, by hand.</p><p>Nobody home? We leave them with a neighbour and tell you which one.</p></section>
<section class="wide"><h2>Where we deliver</h2><p>Everywhere within five miles of Fern Street, six days a week. Further away, ask us and we will find a way.</p></section>
<section class="steps"><h2>When we are here</h2><p>Monday to Friday, 8 to 6</p><p>Saturday, 9 to 4</p></section>
<footer><span>Dahlia Day<br>12 Fern Street</span><span class="number">${NUMBER}</span></footer>
<a class="call" href="tel:+442079460018" tabindex="-1" data-break="phone-far">Call ${NUMBER}</a>
</body>
</html>`;

/**
 * Makes a photo far too heavy without anybody having to download one: the browser draws the same
 * picture at poster size, adds the grain of a camera and saves it in a format that is wrong for photos.
 */
export async function poster(image: HTMLImageElement): Promise<Blob> {
  const canvas = new OffscreenCanvas(1980, 1260);
  const pen = canvas.getContext('2d')!;
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const grain = new OffscreenCanvas(420, 420);
  const dust = grain.getContext('2d')!;
  const data = dust.createImageData(grain.width, grain.height);
  for (let i = 0; i < data.data.length; i += 4) {
    data.data[i] = Math.random() * 255;
    data.data[i + 1] = Math.random() * 255;
    data.data[i + 2] = Math.random() * 255;
    data.data[i + 3] = 26;
  }
  dust.putImageData(data, 0, 0);
  pen.fillStyle = pen.createPattern(grain, 'repeat')!;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/png' });
}
