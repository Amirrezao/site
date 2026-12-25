# Site

**A website review agent that repairs what it finds.**

It opens a page on a phone-sized screen, measures it, pins every problem to the exact spot, tries the repairs on the page itself and measures again. The report shows both versions side by side, a number for every change and the CSS to copy.

[Open the website](https://amirrezao.github.io/site/)

![The start page: the line "Break this page. Watch it get fixed." beside a flower shop printed on cloth. Its photo has a blue seam around it, and a red pin holds a piece of yellow tape that says 1.5:1 next to a pale headline](web/public/share.jpg)

## One engine, wherever it is needed

**On the start page** visitors break a small shop themselves: pale text, a tiny button, a photo that is far too heavy, a field without a name, a phone number that slips to the end of the page. The damage is real, and so is the repair. It is found, fixed and measured again in their browser, usually before the needle has started to sew. Further down they can test their eye against the ruler, and pull at two cards until one of them tears.

**In a bookmark** the same engine works on any page that is open. The page appears twice on a piece of cloth, once as it is and once repaired, with a seam between them that can be dragged. Both sides are live, and both can be pulled. A pocket tape stays on top of the page and measures whatever the pointer touches. Nothing leaves the browser, so it also works on drafts and behind passwords.

**In the cloud** it takes links from everybody. A real Chrome does the measuring, and Gemma 4 adds what a designer would say.

**In a chat** the same reviews can be asked for in words. The server speaks the [Model Context Protocol](server/src/chat.ts), so chat assistants and code editors can start a review, show the report [in a small view of its own](server/src/chat-view.html) and take the repairs into the source code.

**In a repository** it looks after a website that is already there. As a [GitHub action](action.yml) it opens the page every Monday and says so when the score has dropped.

## What a report shows

- **The page as cloth.** A loose thread hangs out of the corner. Whoever pulls it takes the whole page apart, and then it is woven again, thread by thread, with every repair in place.
- **Every repair**, on both versions of the page, with the value before and after. It can also be seen by eyes that squint, that can't tell red from green, that look at a phone in the sun, or that never get the photos.
- **One repair at a time.** The page writes down its own changes while it is being repaired, and the report plays them back.
- **Three errands.** How many screens and taps it takes to call, to see the opening hours and to find the way.
- **How far it stretches.** Longer words, larger letters and a page turned round for right-to-left languages, until something tears.
- **The page without its looks**, the way a screen reader and an assistant get it, and what an assistant could do there.
- **The page at night.** Pull the cord of the lamp and see how bright the page is in a dark room. If it has no night of its own, or a torn one, the report sews one and measures it.
- **Three other outfits.** The repaired page in linen, denim and velvet, with other letters, and with the palest words measured on each of them.
- **Who comes along.** Every company the page calls when somebody opens it, what it leaves behind, and how fast the page would be alone.
- **The label in the collar.** What people see when the link lands in a chat, with a picture made from the page when it has none.
- **How long people wait**, on a phone from this year and on an old one, and what Chrome knows about real visitors.
- **The same address ten years ago**, from an archive of the web.
- **A second fitting.** When the page is reviewed again, every pin of the first report is looked for. It is out, still in, or its words have left the page.
- **Something to take along:** a picture with one honest line on it, a film, a card for a phone call, a PDF, the page as a sewing pattern, an order for coding tools, and an envelope for a developer with the CSS, the list as an issue, a skill, and a test that fails until the numbers are reached.

Two people can look at a report together. Each sees where the other one points, and both move the same slider.

## How a review in the cloud works

```mermaid
flowchart LR
  A[Open<br>phone, 4G] --> B[Measure<br>contrast, sizes, speed]
  B --> C[Look<br>Gemma 4]
  C --> D[Repair<br>on the page]
  D --> E{Did anything<br>break?}
  E -- yes --> F[Take it back<br>try another way]
  F --> D
  E -- no --> G[Measure again]
  G --> H[Report]
```

The page is visited twice, each time in a fresh Chrome.

1. **First visit.** The page loads the way it does on a phone with a 4G connection. Speed, contrast, text sizes, buttons, layout and names are read from the page itself, and so are the facts a customer looks for: phone number, opening hours, address. Contrast on photos is read pixel by pixel. Heavy pictures are saved again at the size they are shown.
2. **In between.** The browser is closed while Gemma 4 looks at the page and writes down what no ruler can measure. It gets the screenshot twice, once clean and once with small numbers on it, so that a note can say exactly what it is about.
3. **Second visit.** The page loads with the lighter pictures and all repairs in place. If a repair breaks something else, only that part comes off again, and the model gets another try. Then everything is measured a second time, and the repairs go on once more, one by one, for the film.
4. **Afterwards.** The model compares both versions without being told which one is new.

## Decisions worth knowing

- **The model never sets the score.** Only measured problems count. Its opinions are written in chalk, and readers can rub them out.
- **An opinion has to prove itself.** Every note must quote words that are really on the page. A note that the measurements or the facts contradict is [thrown out](engine/src/agent/proof.ts), and the report says so.
- **A page can't talk the agent into anything.** Text from a reviewed website goes to the model as material inside a closed block. Its answer has a fixed shape, and its CSS passes [a filter](engine/src/agent/patch.ts) that allows plain values for a short list of properties, on elements it was shown.
- **Repairs have to do no harm.** A rule for a whole class may only reach other elements if they stay readable on their own background. A guard watches for sideways scrolling, cut-off text, collisions and menus that wrap.
- **A false alarm is worse than a missed one.** The checks were tried on real templates, and what looked wrong but wasn't became [a page of its own](engine/test/review.test.ts) in the tests: a row that slides sideways, a menu that waits next to the screen, a caption below the edge of its frame.
- **What lies behind the words decides.** Website builders hardly ever paint a section itself. They fill it with an empty box, or with `::before`, and lay the words on top. Whoever only asks the parents of some words what is behind them takes white words on dark blue for white on white, and "repairs" them until nobody can read them. So [the engine looks for these boxes](engine/src/probe/dom.ts), and takes a picture of the spot before it gives words another colour. [Pages built that way](engine/test/sheets.test.ts) are part of the tests.
- **New parts of the web are extras.** In Chrome 157 and later the shop on the start page is woven into cloth that moves, with [HTML-in-Canvas](web/src/table/cloth.ts). The page is taken apart and woven again by [a loom that runs on the graphics chip](web/src/weave/threads.wgsl), with WebGPU. In the bookmark, threads run [under the words themselves](engine/src/probe/live-marks.ts) without a single element being added to the page. The [pocket tape](web/src/fit/pocket.ts) is a small window that stays on top, where the browser has one. Pins fall into place with scroll-triggered animations, and a pin travels to its finding with a view transition that only covers that part of the page. Assistants in the browser can use the page through [WebMCP](web/src/parts/tools.ts) where it is switched on. Films are made on the visitor's own device with WebCodecs. Every one of them has a plain version for everybody else.
- **It works without the model.** When the daily quota is used up, the report still has every measurement and repair.
- **The website passes its own review.** Every release is opened by the same agent, and it isn't published if the agent finds something that would bother a visitor.
- **Little is kept.** There are no cookies and no tracking. Visitors are counted by a hash that changes every day, and reports are deleted after 45 days. A table for two passes on where somebody points, has no way to send words, and forgets everything when it is left.

## What it is made of

| Folder | What is in it |
| --- | --- |
| [`engine`](engine/src) | The agent: visits, checks, repairs, score, model. Plain TypeScript that runs with any Chrome. |
| [`engine/src/probe`](engine/src/probe) | The part that runs inside the reviewed page. It is bundled twice: complete for reviews, and light (45 KB) for the start page. |
| [`server`](server/src) | Cloudflare Worker with two Durable Objects. One is the desk with the queue, the limits, the live stream and the reports. The other is a table for two people. |
| [`web`](web/src) | The website. TypeScript and CSS, no framework. |
| [`web/src/table`](web/src/table) | The first page: the shop, the needle, the moving cloth and the race against it. |
| [`web/src/weave`](web/src/weave) | The loom: one version for the graphics chip, and a plain one. |
| [`web/src/fit`](web/src/fit) | What the bookmark opens on other websites. |
| [`samples`](samples) | Three made-up shops with real mistakes, one of them a second time after its owner has worked on it, and the script that reviews them. |

Everything fits in free plans: GitHub Pages for the website, and on Cloudflare the free daily minutes of Browser Run and the free daily quota of Workers AI. The server stops taking new links before those run out, so there is nothing to pay.

## Run it on your computer

You need Node 22 or newer. The tests and the samples also need Chrome.

```sh
npm install
npm run dev          # the website, with the samples and the bookmark
npm test             # unit tests, and full reviews in a real browser
npm run self         # the agent reviews this website (after npm run build)
npm run samples      # reviews the three shops again
npm run fit -- https://example.com    # reviews any page, and puts the report into a folder
```

To try the whole thing with live reviews, start the server in one window and the website in another. The model is left out here, because it needs an account.

```sh
npm run dev:server
VITE_SERVER=http://localhost:8787 npm run dev
```

## Put it online

**The website**

1. Push this folder to a repository called `site`.
2. Open *Settings → Pages* and choose *GitHub Actions* as the source.
3. The workflow checks, builds and publishes on every push to `main`.

**The server**

1. In the Cloudflare dashboard, open *Workers & Pages*, select *Create application*, then *GitHub*, and pick the repository.
2. Keep the name `site` and the suggested settings, and select *Save and Deploy*.
3. In the settings of the new Worker, add a secret called `OWNER_KEY` with a long password of your choice. It unlocks five reviews a day that visitors can't use up.
4. Copy the address of the Worker into `server` in [`web/site.config.json`](web/site.config.json) and push. The link field appears on the start page.
5. Open the website with `#owner` at the end of the address and save the same password there.
6. For reviews in a chat, add the address of the Worker with `/mcp` at the end as a connector in your assistant. The start page shows it too.
7. If you like, add a second secret called `GOOGLE_KEY`, and reports also show what Chrome knows about real visitors. The key is free: in the [Google Cloud console](https://console.cloud.google.com/apis/library), switch on *Chrome UX Report API* and *PageSpeed Insights API* and create an API key that is limited to these two. Without it, that part of the report stays out.

Until step 4 the start page, the bookmark and the samples work, and links can't be sent in yet. The name, the address and the contact links are in the same file. If the website lives somewhere else, change `SITE_ORIGIN` in [`wrangler.jsonc`](wrangler.jsonc) too.

**The action**

Any repository can use it, once this one is public. The report has these lines ready to copy, with the right address in them.

```yaml
- uses: amirrezao/site@main
  with:
    url: https://example.com/
    least: 80
```

## Credits

Dahlia Day, Trattoria Lupo, Fern & Fold and Northside Cycles are made up. Their photos, the cloth, the pins and the needle are 3D scenes made for this project. The companies that come along with some of them are made up as well. The typefaces are [Archivo](https://github.com/Omnibus-Type/Archivo), [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) and [Young Serif](https://github.com/noirblancrouge/YoungSerif), and the outfits also wear [Bodoni Moda](https://github.com/indestructible-type/Bodoni) and [Jost](https://github.com/indestructible-type/Jost). Part of the accessibility checks come from [axe-core](https://github.com/dequelabs/axe-core), the films are written with [Mediabunny](https://github.com/Vanilagy/mediabunny), the repairs are recorded and played back with [rrweb](https://github.com/rrweb-io/rrweb), and [third-party-web](https://github.com/patrickhulce/third-party-web) knows which company an address belongs to. Their licences are listed in [`licences.txt`](web/public/licences.txt).

Site is a concept project by [Amirreza Ashab](https://github.com/amirrezao). All rights reserved, see [LICENSE](LICENSE).
