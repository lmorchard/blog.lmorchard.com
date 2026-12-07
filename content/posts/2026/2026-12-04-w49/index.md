---
title: Perfboard promises and turkey smoke (Weeks 48–49)
date: 2026-12-04T00:00
thumbnail: 7718489f520d.jpg
tags:
  - weeknotes
  - 3d-printing
  - hardware
  - ai
  - agents
  - golang
  - thanksgiving
layout: post
type: entry
draft: false
---

TL;DR: Catching up on two weeks of neglected drafts: kept my promise to solder the motorized blinds controller onto perfboard and 3D print a case in days instead of years, built a glowing "Demon Core" lamp, and smoked a holiday turkey on the Weber kettle grill out in the rain.

<!--more-->

<nav role="navigation" class="table-of-contents"></nav>

## Shocking blind controller development

Back in [Week 47](https://blog.lmorchard.com/2026/11/19/w47/), when I brute-forced the radio protocol for our proprietary kitchen window blind remote using an nRF24L01 module and an ESP32, I wrote:

> It's currently an ugly breadboard contraption sitting on a shelf, but once I'm confident it's reliable over a few weeks, I'll solder it onto perfboard and 3D print a tidy case. (Sure I will. Ask me about this in a year or three.)\*

Well, feast your eyes on this shocking development: [against all odds, I soldered it up on perfboard and made a case for it](https://masto.hackers.town/@lmorchard/117697651840993879) in roughly nine days.

<image-gallery>

<figure>

![A green perfboard circuit board with point-to-point soldered wires bridging holes](c505c86c237c.jpg)
</figure>

<figure>

![An open black 3D-printed project case showing an ESP8266 and nRF24L01 radio module neatly tucked inside](b79c4e57ff15.jpg)
</figure>

<figure>

![A closed black rectangular 3D-printed enclosure sitting on a wooden bench](51c7d0e0f85d.jpg)
</figure>

<figure>

![The finished black controller box resting on a shelf alongside a mini power amp and two squirrel figurines](7718489f520d.jpg)
</figure>

</image-gallery>

I know. I'm as stunned as you are. Usually my "temporary" perfboard circuits live in a tangle of jumper wires until the next presidential administration. But having an open breadboard in the kitchen was bothering me. So, I sat down at the workbench, did the point-to-point soldering, measured the assembly with calipers, and printed a snug snap-fit box.

I designed the enclosure using [build123d](https://github.com/gumyr/build123d), a Python-based code-CAD library. I've never gotten good with CAD GUIs, but writing procedural geometry where caliper measurements plug straight into named variables—and iterating on snap-fit latches, internal ledge supports, and the USB aperture directly in code—feels so much more natural to how my brain works.

It now lives quietly on the shelf in the living room next to the stereo amplifier and a pair of 3D printed squirrels, dropping the kitchen blinds whenever the afternoon sun hits the glass.

## Behold, a demon

On the other side of the workbench, I also [spent an afternoon playing around with making a glowing "Demon Core" lamp](https://masto.hackers.town/@lmorchard/117696877064253483):

<image-gallery>

<figure>

![A screwdriver wedged between two 3D-printed silver hemispheres propping open a glowing LED orb](42e49926d953.jpg)
</figure>

<figure>

![Close-up of a DIY light-up sphere emitting bright blue light with a tool holding the lid open](0c35b0358a8c.jpg)
</figure>

<figure>

![The DIY light-up sphere with a silver dome cover barely propped open by a screwdriver](7168ecc1ce68.jpg)
</figure>

</image-gallery>

I ended up shoving an entire roll of flexible LED strip into the core in a jumble just to see how the light diffused through purple PLA.

I think it needs a much more opaque diffuser core before I'm happy with it, but watching the internal glow peek through the seams while holding the lid open with a comically oversized flathead screwdriver was deeply satisfying.

<youtube-embed video-id="a39t3__-8uM"></youtube-embed>

The real Demon Core was a 6.2-kilogram sphere of plutonium that killed two Los Alamos physicists in separate accidents, in 1945 and 1946, when a reflective shell of tamper material slipped into place and briefly pushed the thing past critical.

Both times the victim's hand was holding the reflector that slipped; both times they absorbed a lethal flash of neutron radiation in a fraction of a second. Louis Slotin, the second physicist, used a screwdriver to prop the thing open. He died nine days later. Hopefully, UV LEDs don't have the same effect on me.

The core itself survived both accidents, was eventually melted down in 1946, and its material was recast into other weapons components. It's a deeply grim artifact to style a desk lamp after. But, I think it's hilarious.

## Heat applied to bird

Thanksgiving, and the household error rate was up to its usual standard.

The annual outdoor roast started [later than planned](https://masto.hackers.town/@lmorchard/117685189521804670) after the customary hunt for charcoal chimneys and recalcitrant fire starters. Heat got applied to bird eventually:

<image-gallery>

<figure>

![A whole raw turkey in a foil pan on a charcoal grill, ready for smoking](59e5526793cc.jpg)
</figure>

<figure>

![An overhead shot of a black Weber kettle grill with a built-in thermometer, surrounded by green foliage and fallen leaves](5ec2dca3b3fe.jpg)
</figure>

<figure>

![Me in glasses and a Star Trek shirt taking a bewildered selfie in front of the smoking kettle grill](da6b0ba2e36a.jpg)
</figure>

</image-gallery>

Roasting out on the Weber keeps the kitchen oven free for pies, keeps the house from turning into a sauna, and gives the meat just enough applewood smoke to feel special without tasting like an ash bucket. I look suitably bewildered in that selfie, which is my general resting state.

With the bird under the lid I did the only sensible thing a cold Pacific Northwest afternoon asks for, which was [to build more fire](https://masto.hackers.town/@lmorchard/117685296407085232):

<figure>

![A fire pit on a stone patio with burning logs and smoke, metal cover propped open](6b1a675ce446.jpg)
<figcaption>Also: more fire</figcaption>
</figure>

Sitting by a fire pit in damp November, checking a thermometer every twenty minutes, is close to my ideal holiday speed.

The roast did not entirely cooperate. It got dark, then it started raining, then half the coals went out with the bird sitting at 160°F, so [we retreated indoors](https://masto.hackers.town/@lmorchard/117685862807353196) to an oven that could carry it across the finish line.

[Final report](https://masto.hackers.town/@lmorchard/117686251552695812): turkey was delicious, nobody mad at me.

## Miscellanea

An especially large collection of further nuggets, reading, and bookmarks accumulated across the fortnight:

<div class="weeknote-miscellanea">

- **The porta-potty PC**: Kari reviewed [what might genuinely be the weirdest PC case ever made](https://www.youtube.com/watch?v=d-GGLIyui4o)—a full desktop computer enclosure modeled with uncanny precision after a plastic portable construction toilet. The commitment to the bit, down to the molded plastic texture and the little green "occupied" latch, is the whole point.

  <youtube-embed video-id="d-GGLIyui4o" thumbnail="da4913e91303.jpg"></youtube-embed>

- **Wilding the personal computer**: Stephen Hood gave a talk and demo on [what an open-source computer for the AI era actually looks like](https://www.youtube.com/watch?v=ps-VCoIo_FQ), running fully locally and powered by Telepath's Television. The companion [ai-computer-cookbook](https://github.com/telepath-computer/ai-computer-cookbook) has schematics and recipes to assemble your own hardware for it.

  <youtube-embed video-id="ps-VCoIo_FQ" thumbnail="62e41d35b2e0.jpg"></youtube-embed>

- **A browser agent with a real browser**: Mozilla shipped [@mozilla/firefox-mcp](https://www.npmjs.com/package/@mozilla/firefox-mcp), an MCP server that drives Firefox over WebDriver BiDi for agentic browsing *and* agent-assisted web development — console, network, debugger, profiler. The second use case is the interesting one: an agent that can look at the page it just broke, not just one that fills in forms.

- **Holding slop accountable**: naildrivin5 makes [the case that the only real answer to AI slop is consequences for the product owner](https://naildrivin5.com/blog/2026/11/18/the-answer-to-slop-is-accountability.html?ref=sidebar). Low-quality synthetic output degrades products, and the only force that reliably reverses the decline is holding somebody directly responsible for what the system emits.

- **A game about being a subagent**: [worker755](https://github.com/gulivan/worker755) is a browser game where an AI manager believes you are its subagent. I have not played it, and I suspect it would hit uncomfortably close to home.

- **Hiring golems**: Silicon Money made a solid autopsy of [how automated AI hiring pipelines backfired](https://www.youtube.com/watch?v=jm-GBNQE34Q) on the companies that deployed them — for both sides of the transaction.

  <youtube-embed video-id="jm-GBNQE34Q" thumbnail="f6e2529cd4d1.jpg"></youtube-embed>

- **I Do Not Like These Robots**: Sci-fi author Becky Chambers released [a delightful mini-zine titled "I DO NOT LIKE THESE ROBOTS"](https://masto.hackers.town/users/lmorchard/statuses/117723651329121545/activity), articulating that warm, humane skepticism toward corporate automation that resonates deeply with anyone building home-cooked tools.

- **Attention Kmart shoppers**: Someone has lovingly preserved [dozens of original cassette tapes broadcast over Kmart in-store PA systems](https://www.attentionshoppers.net/) between 1973 and 1992, complete with low-key Muzak and cheery announcements about blue-light specials. Pure acoustic time-travel.

- **Solder-bench dreaming**: I fell down another rabbit hole of cheap test gear and bench tools. The neatest find was the [EspoTek Labrador](https://espotek.com/labrador/), an open-source $29 USB oscilloscope and signal generator, and Wellys has [a great intro to analyzing circuits with it](https://wellys.com/posts/lab_introduction/). Meanwhile Adrian showed off [new open-source firmware for the Zoyi ZT-703S](https://www.youtube.com/watch?v=gU0FGii4Mjo), turning a budget handheld scope into a much cleaner lab tool.

- **Retro silicon keeps getting better**: Joe's Computer Museum offers the [A2Pico 2 multi-function card](https://jcm-1.com/product/a2pico2/)—an RP2040 expansion card for the Apple II that emulates floppy drives, memory, and serial ports on one board. Pair it with [FujiNet for networked storage](https://jcm-1.com/product/fujinet-for-apple-ii/) and 8-bit machines have better peripheral support than some modern laptops.

- **The ACARS map I cannot stop looking at**: Someone has been scraping 1.77 million airline crew text messages and turning them into radar-green statistical infographics. The [Excreta Explorer](https://acarsdrama.com) ranks every seat on a single-aisle aircraft by how likely you are to be excreted upon — 25C at 3.7× average, middle seats statistically the driest aboard, "the lavatory remains undefeated." The companion [Anger Map](https://acarsdrama.com) puts seat 1A at 5.1× average for rudeness, because you are closer to the crew and closer to the drinks. An extremely silly use of excellent data work, and I endorse all of it.

- **Portland's glowing red nose**: The Oregonian shared a short video of [Portland's historic White Stag sign receiving its annual red neon nose](https://www.youtube.com/watch?v=9AV7ne7alhQ) for the holidays. It's not officially December in the Pacific Northwest until the neon stag is glowing over the river.

  <youtube-embed video-id="9AV7ne7alhQ" thumbnail="007b9f061dc0.jpg"></youtube-embed>

- **The paper is no longer a signal**: Computer scientist Daniel Lemire wrote a sharp note arguing that [writing an academic paper is no longer a reliable signal](https://lemire.me/blog/2026/11/30/writing-a-paper-is-no-longer-a-signal/) of technical competence or discovery, now that generative writing has dismantled traditional peer-review proxies.

- **Model weights that explain themselves**: Simon Willison [ran Qwen locally to interpret model weights](https://simonwillison.net/2026/Nov/3/qwen-can-interpret-model-weights/) and came away with the right grounded take — cool paper, unjustified commentary. He is not ready to declare source code obsolete and our future populated by incomprehensible machines editing their own weights.

- **Go, with pixels**: I keep collecting gamedev material, aspirationally — [Ebitengine](https://ebitengine.org/) for 2D rendering, [donburi-ecs](https://github.com/yohamta0/donburi-ecs) for entity-component structure, and [a good essay on why ECS is a mental model shift rather than just a performance trick](https://threedots.tech/post/making-games-in-go-ecs/). Somewhere in there is a small game I keep not writing.

- **A crow with a journal**: [Be Like a Crow](https://criticalkit.itch.io/be-like-a-crow) is a solo journaling RPG where you play a corvid in a gothic, cyberpunk, or fantasy setting, hoarding shiny objects. The kind of thing that would have been a childhood obsession if it had existed in 1987.

- **SID chip as a live instrument**: [SiDJ turns a cheap M-VAVE FM-1 controller into a C64 SID deck](https://thomasj.github.io/fm1-sidj/) — cycle-exact Commodore 64 inside the hardware, forty years of SID music, every voice remixable live from the keys and a vinyl fader. Genuinely lovely engineering in service of something delightful.

- **Pocket synth tinkering**: Dropped the [M-VAVE FM-1 portable synthesizer keyboard](https://www.aliexpress.us/item/3256812842721145.html) onto my wishlist after seeing the SiDJ C64 player hacks.

- **Pocket-sized tinkering**: A hands-on review of the [tiny Waveshare ESP32-S3 board](https://www.youtube.com/watch?v=IA_vEhaeo8c), with display and battery power. My breadboard graveyard does not need another resident. It is getting another resident.

  <youtube-embed video-id="IA_vEhaeo8c" thumbnail="3ce1c02a15bd.jpg"></youtube-embed>

- **Music and machines**: Listened to [Light Box](https://lightboxpodcast.com/), a thoughtful 10-part documentary podcast investigating what happens to human artistic expression and identity as algorithmic music generation proliferates.

- **Agentic circuit design**: Tim's Blog has an experiment where [an AI designed an analog synthesizer](https://cpldcpu.github.io/2026/11/14/touchsynth/) from circuit concept through PCB layout. Fascinating and a little unsettling for hardware tinkering.

- **How To Make Almost Anything**: MIT's [HTMAA 2026 course site](https://pub.cba.mit.edu/863.26/site/) is public, with student documentation. Every time I look at this I want a shop with a mill in it, and every time I remember I have a garage and no mill.

- **Coffee arithmetic**: [An inside look at Nespresso's "Project Olympus"](https://alvinbunk.wordpress.com/2026/11/01/nespresso-project-olympus/), the internal program that quietly shaved grams out of every pod under the banner of recipe optimization. Enshittification with a tasteful chrome finish.

- **The Forest Service has Bigfoot files**: The U.S. Forest Service quietly [published decades of historic Bigfoot sighting records](https://www.popsci.com/science/bigfoot-sightings-united-states-forest-service/) to its FOIA reading room. Recommended as conversational deflection material, though this year we did not need it.

- **Holiday 3D print queue**: Dropped a few festive models onto the Printables queue for December, including this [Santa Hat & Scarf Black Cat kit card](https://www.printables.com/model/1903889-santa-hat-scarf-black-cat-kit-card) that snaps together without glue, [Rudy the low-poly Christmas reindeer](https://www.printables.com/model/1929043-rudy-cute-low-poly-christmas-reindeer), and a [low-poly Kaepora owl](https://www.printables.com/model/1932763-low-poly-kaepora) from *Zelda*.

- **Podcasts, in passing**: *T*he Vergecast spent the fortnight on Jensen Huang's return to Nvidia, why [newsletters aren't dead but email might be](https://verge.supportingcast.fm/content/eyJ0IjoicyIsImMiOiIyMzQ2MTUwMSIsInUiOiIyNjE4MjQ3IiwiZCI6IjE3OTYxMTkyNTQiLCJrIjoxMDQ5MX18N2NiNWUzYmFmMWQ1NDM5NjE0NGY0ZjI4OTAwOTdhMmNkOGJkMDcyMGZlNTdlYWE2Yjg4MjIzNGRmMjlhZjM1OQ.mp3), and [why you still need to buy your own domain](https://verge.supportingcast.fm/content/eyJ0IjoicyIsImMiOiIyMzQ3NzU2NiIsInUiOiIyNjE4MjQ3IiwiZCI6IjE3OTYyMDU2MzgiLCJrIjoxMDQ5MX18YjM5MzA0Zjg1MTU4NDUzNjJmYzMyMGRjYWRkZmJkZGYzMzUzYWI4M2ZkMDlhYzQwNDA1MTQ4MGY0YWYzYTJlYg.mp3). *Version History* covered thirty beeping years of Tamagotchi, which is a sentence that made me feel ancient.

- **On rotation**: A moody synth-pop and post-punk mix carried the fortnight: Nite's ["Oblivion (My Obsession)"](https://open.spotify.com/track/4FvsRf13QmBdJ5l4oSnMyk), Ari Mason's ["Do You Believe In The Existence Of Extraterrestrials?"](https://open.spotify.com/track/25EDyfn5TBNdoJ2f2qBUpf), Sleigh Bells' ["24"](https://open.spotify.com/track/5WAbnb1ShB1kTLgMnP2nI5), TV On The Radio's ["Could You"](https://open.spotify.com/track/5CLKEN5rrnK66KmbXtjVRx), Susanne Sundfør's ["Accelerate"](https://open.spotify.com/track/4Np1qE5eVNjt23Yf86Rwe8), Young Ejecta's ["Into Your Heart"](https://open.spotify.com/track/3XSfnCC3y79QFT3ETft2O2), Assemblage 23's ["Drive"](https://open.spotify.com/track/7D5SH6KSuQ4hepj3sy9vaK), Kontravoid's ["Native State"](https://open.spotify.com/track/7FQZJZqNmI7HmwOqZm45QC), and The Horrors' "More Than Life."

</div>
