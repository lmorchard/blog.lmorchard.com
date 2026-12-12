---
title: A pocket synth ate my week (Week 50)
date: 2026-12-11T00:00
thumbnail: c4bb7964685b.jpg
tags:
  - weeknotes
  - music
  - hardware
  - 3d-printing
  - cats
  - homelab
layout: post
type: entry
draft: false
---

TL;DR: A belated-birthday pocket synth derailed my week into its homebrew firmware scene, I snapped the thermistor wires clean off the 3D printer right when the cats needed fresh grass, and I disappointed the park crows by forgetting the peanuts.

<!--more-->

<nav role="navigation" class="table-of-contents"></nav>

## Ridiculous noises on demand

For my birthday this year, [I received](https://masto.hackers.town/@lmorchard/117741101409298726) a hot pink and purple [M-VAVE FM-1](https://www.cuvave.com/product?id=fm-1). It's an [absurdly cheap](https://www.aliexpress.us/w/wholesale-m-Vave-fm%2525252d1.html?g=y&SearchText=m+Vave+fm-1&sortType=price_asc), battery-powered FM synth and groovebox about the size of a paperback. I'm looking forward to making lots of stupid noise with it:

<image-gallery>

<figure>

![A pink and purple M-Vave portable synthesizer resting on a carpet](88adb6a20634.jpg)
<figcaption>Belated birthday hardware</figcaption>
</figure>

<figure>

![A pink M-Vave synthesizer with digital screen, knobs, and sliders](20bd17f78942.jpg)
</figure>

<figure>

![A purple M-VAVE synthesizer sitting on a keyboard running SiDJ with waveform display](c4bb7964685b.jpg)
<figcaption>Running SiDJ on the FM-1, four decades of Commodore chiptunes in a pocket box</figcaption>
</figure>

<figure>

![Screenshot of Baud Girl's FM-1+VA installation page showing a cute synth graphic and completion message](c9f463aa385e.png)
<figcaption>Web MIDI firmware flashing has come a terrifyingly long way</figcaption>
</figure>

</image-gallery>

Naturally, before I even managed to compose a single bar of music, I fell clean down the rabbit hole of [its homebrew firmware scene](https://thefirmwarehub.com/).

Turns out, the manufacturers [open sourced the firmware for the thing](https://github.com/m-vave/fm1_open). That, in turn, has led to scores of folks tinkering and turning it into everything under the sun. Within an hour of unboxing, I had [SiDJ firmware running on it](https://masto.hackers.town/@lmorchard/117746429447841864), which embeds a cycle-exact Commodore 64 SID emulation chip engine directly onto the hardware.

From there, things snowballed. I bookmarked [Felucca](https://github.com/hugelton/Felucca) for alternative synthesis, [sloop-fm1](https://github.com/isod89/sloop-fm1) for live looping, and [m-bootloader](https://github.com/jvitkauskas/m-bootloader), an open-source Rust bootloader with recovery menus over USB MIDI. Then I found [Baud Girl's FM-1+VA](https://masto.hackers.town/@lmorchard/117746723568021593), which has one of the most delightful web-based firmware installers I've ever seen, running right in Chrome.

The neatest find of the week was [fm1-backup-restore](https://masto.hackers.town/@lmorchard/117748089876853011), an open-source Android app. Plug the FM-1 into your phone with a USB-C cable, and you can snapshot the current flash and swap between Baud Girl, SiDJ, or stock in about sixty seconds.

I also found [replacement encoder knobs on Printables](https://www.printables.com/model/1871095-6mm-trim-pot-cap-encoder-knob-for-korg-volca-rolan), because the stock knobs on this device are clearly engineered for ants.

Let's see how long I stay fixated on this thing, ideally with headphones so as not to annoy the rest of the house. 😅

## I bent my wookie

The 3D printing side of the workbench opened the week on a high note. I designed and printed [a neat little expanding button gauge](https://www.printables.com/model/540666-button-gauge) for my wife using color-change filament. It's an accordion-style gadget that expands and contracts, so each of these is the same print in a different configuration:

<image-gallery>

<figure>

![A 3D-printed expanding button gauge fanned open into a row of purple and white segments](3057e1211e8e.jpg)
<figcaption>Printed on the Prusa MK4S with color-change filament</figcaption>
</figure>

<figure>

![The same expanding gauge printed as interlocking purple and light blue bars in a repeat pattern](fc6dbb1d5b3a.jpg)
</figure>

<figure>

![The expanding gauge printed in white with purple and silver accents](bc8f21373f91.jpg)
</figure>

<figure>

![The expanding gauge printed in purple and white, folded into a zigzag](c66403da1837.jpg)
</figure>

</image-gallery>

The victory lap didn't last. Midweek, while chasing down a stubborn nozzle clog, things took a turn:

> Aw, balls. Those wires aren't supposed to come out.

<figure>

![Close-up of a 3D printer hotend assembly with broken wires resting on a build plate](88c0e45f968f.jpg)
<figcaption>Heater block, Meet Detached Thermistor Wires</figcaption>
</figure>

<youtube-embed video-id="-GJjm1nSoYM" thumbnail="faab878db13a.jpg"></youtube-embed>

[I broke my 3D printer](https://masto.hackers.town/@lmorchard/117760438362486151). The thermistor leads crumbled right at the cartridge neck. Luckily, it's a [super cheap replacement part from a local store](https://west3d.com/products/prusa-mk4-replacement-heater-thermistor-and-heat-block-complete-kit?). 

But, the timing was catastrophic because Minnaloushe had an urgent build order on the docket: [fresh cat grass cups](https://www.printables.com/model/669042-cat-grass-cup).

<figure>

![Two black 3D-printed planters with cat grass on a kitchen counter](147d394169c4.jpg)
<figcaption>Minnaloushe's emotional support greens</figcaption>
</figure>

That cat loves his grass with an intensity bordering on religion. We legitimately need one of these planters in every room of the house.

## Cats

Speaking of the cats, the critters are doing well. Cosmo Kitten [napped and plotted](https://masto.hackers.town/@lmorchard/117757917135446605) his annual campaign against the Christmas tree. Minnaloushe was occupied elsewhere, [utterly overwhelmed by crinkles](https://masto.hackers.town/@lmorchard/117760075860573525) — when he isn't [curled up in a bed napping aesthetically](https://masto.hackers.town/@lmorchard/117737471809143569), that is.

And at bedtime, the two former rivals were [spotted in the bathroom in quiet cahoots](https://masto.hackers.town/@lmorchard/117757930349141675), Minnaloushe on the rug and Cosmo atop the vanity. It seems the détente is holding.

Then there's [Miss Biscuit](https://masto.hackers.town/@lmorchard/117769911543744820), who runs a one-cat hospitality operation for the meeting room. I had the door closed for a call, so a mouse was sent in for her. Later I opened the door and a Miss Biscuit came in to investigate.

<image-gallery>

<figure>

![A ginger and white cat sleeping peacefully curled up in a cat perch](569e3f0a3b50.jpg)
<figcaption>Cosmo, resting between tree-toppling sorties</figcaption>
</figure>

<figure>

![A black cat sitting on a rug surrounded by shiny metallic foil crinkle balls](ae1bf6d7b2ee.jpg)
<figcaption>Minnaloushe and his hoard of foil crinkles</figcaption>
</figure>

<figure>

![A black cat curled up asleep in a round purple cat bed under dim blue light](7375d67d07fd.png)
<figcaption>Minnaloushe, napping aesthetically</figcaption>
</figure>

<figure>

![Two cats in a bathroom: a white and orange cat with a bow tie sits on a blue vanity, while a black cat lounges on a colorful rug below](6c41ebc5fb74.jpeg)
<figcaption>Paw diplomacy, holding</figcaption>
</figure>

<figure>

![A blue mouse toy with a string lying on a worn wooden floor near the corner of a cabinet](5bd95967aa21.jpg)
<figcaption>Mouse, delivered</figcaption>
</figure>

<figure>

![A fluffy gray cat with white paws sitting attentively on a hardwood floor, gazing at a blue feather toy](cdc28dc43ece.jpg)
<figcaption>Miss Biscuit, on the case</figcaption>
</figure>

</image-gallery>

## Crow diplomacy

On Wednesday, I performed the rare ritual of [actually leaving the house](https://masto.hackers.town/@lmorchard/117760414187352426). I went to a local coffee shop, then took a walk through the neighborhood park.

I didn't bring any peanuts. This turned out to be a grave diplomatic error. The local park crows recognized me anyway, resulting in several confused close fly-bys, vocal scolding, and palpable disappointment from the local corvid union. 

Still, there is something quietly wonderful about a dozen wild crows remembering your face and escorting you down the footpath for twenty minutes just in case you find something in your pockets.

## Miscellanea

A collection of bookmarks, videos, and reading from the week:

<div class="weeknote-miscellanea">

- **The Telephone: A New History**: James Gleick has a new book coming out, [*The Telephone: A New History*](https://www.amazon.com/dp/0374618941), tracing the technical, cultural, and social evolution of the telephone network. I really dug Gleick's *The Information*, so this went straight to my reading wishlist.

- **Cyberpunk orthopedic surgery**: Two patients in New York are [suing orthopedic surgeons for implanting "smart" knees without their knowledge or consent](https://www.beckersspine.com/orthopedic/2-patients-sue-surgeons-over-smart-knees-implanted-without-consent/). The implants come equipped with Li-ion batteries and emit proprietary telemetry to monitor joint mobility post-op. We have officially reached the point where your own knee replacement might require a privacy policy.

- **All code is slop (except mine)**: Lauren Tan gave a sharp talk at AI Engineer exploring software quality, code patterns, and driving agent trust:

  <youtube-embed video-id="O_zcc6Xl12g" thumbnail="4c227756f1ac.jpg"></youtube-embed>


- **AI proving unreadable theorems**: Hank Green did a thoughtful video essay on recent mathematical proofs generated by machine learning systems that work, yet are [completely beyond human capacity to understand or intuitively check](https://www.youtube.com/watch?v=LvvG21CpaS4)—and therefore quite possibly useless to have produced in the first place:

  <youtube-embed video-id="LvvG21CpaS4" thumbnail="71527fd29b15.jpg"></youtube-embed>


- **Speaking of the Demon Core**: Fresh off my desk lamp project last week, I found Adam Savage on Tested [building his own replica Demon Core](https://www.youtube.com/watch?v=V1Y4UR8xqxA), complete with aluminum hemispheres and precision spacers. He did not use a flathead screwdriver to hold it open or die painfully of radiation exposure.

  <youtube-embed video-id="V1Y4UR8xqxA" thumbnail="31c3310f3fa3.jpg"></youtube-embed>


- **The State of Agentic Engineering**: Kieran Gill published [a grounded assessment of agentic coding workflows](https://blog.kierangill.xyz/state-of-agentic-engineering) that mirrors much of what I've found in practice: agents excel at bounded tasks, but the human remains the architect, system boundary enforcer, and test validator.

- **The Quiver**: Over on Rands in Repose, Michael Lopp shared [his personal quiver of prompts and tools](https://randsinrepose.com/archives/the-quiver/) for daily thinking and writing with LLMs. Always interesting to see how other writers incorporate models into their personal loops without surrendering to slop.

- **Easter egg archaeology**: Nelson's Weblog built [an Atari 2600 Adventure easter egg generator](https://www.somebits.com/weblog/culture/games/adventure-easter-egg-generator.html), letting you generate custom 2600 ROM hacks that place your own name inside Warren Robinett's famous secret room.

- **Switch board tracing**: For anyone tinkering with console repairs or hardware mods, ForterFix has [an interactive Nintendo Switch PCB layer viewer](https://forterfix.com/switch_layers) that lets you peel back individual copper and trace layers on the board. Super fascinating to see how many layers this friggen thing has, because I sometimes forget how far we've come from simple PCBs with just a top and a bottom and through-holes between.

- **Heavy rotation**: A heavier post-punk and synth lineup accompanied the workbench this week: Killing Joke's ["Asteroid"](https://open.spotify.com/track/2EeYKi53PKRHvOc5zfMAeS) and ["Total Invasion"](https://open.spotify.com/track/2V5SEUzNiKjqxK73uISfaE), Manic Street Preachers' ["Motorcycle Emptiness"](https://open.spotify.com/track/6Ubz7S4IFSWVxlkMiRyMIK), Kite's ["Step Forward"](https://open.spotify.com/track/6zS9iQgUsCgKNvjnHSJ7K3) and ["The Rhythm"](https://open.spotify.com/track/4jtkuzB9i218Utx0dGZi84), Torul's ["Try"](https://open.spotify.com/track/3SgLd3O9qpG64LnJzKv5Ui), Ari Mason's ["Dressed For Space"](https://open.spotify.com/track/4aJJVFaUj3KNNnAnTn83su), and Priest's ["A Signal in the Noise"](https://open.spotify.com/track/44pfv2dgOOvMt0oLRy3AJp).

</div>

And that brings us up to date for Week 50. Next up: replacing the MK4S heater block, planting another crop of emotional support grass, and maybe finally writing a four-bar loop on the pink synthesizer.
