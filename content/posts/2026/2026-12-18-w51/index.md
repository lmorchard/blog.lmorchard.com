---
title: Spicy pillows and unbent wookies (Week 51)
date: 2026-12-18T00:00
thumbnail: 6fa65678c8a8.jpg
tags:
  - weeknotes
  - music
  - hardware
  - 3d-printing
  - homelab
  - cats
  - pdx
layout: post
type: entry
draft: false
---

TL;DR: Found a terrifyingly bloated lithium battery bulging under my laptop trackpad, fought through a comedy of 3D printer repairs to finally deliver the cat's emotional support grass, rounded up my sprawling personal websites into an outpost network, and spent the cold snap watching the cats discover heated beds.

<!--more-->

<nav role="navigation" class="table-of-contents"></nav>

Before we get into it, if you want something to listen to while you read, I made a holiday mixtape: [*From the Frost to the Fire*](https://mixtapes.lmorchard.com/03-wheel-of-the-year/from-the-frost-to-the-fire/):

<iframe style="border-radius:12px;" src="https://mixtapes.lmorchard.com/03-wheel-of-the-year/from-the-frost-to-the-fire/embed/" width="100%" height="800" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>

## Cats

Cosmo guarded his plush peas, Miss Biscuit claimed her favorite patch of bathroom towel, and Minnaloushe spent long stretches [charging in voidmode](https://masto.hackers.town/@lmorchard/117797263835141635) in the high tree perch.

As the cold settled into the house this morning, the whole trio discovered the warmer options. [Minnaloushe was very pleased with his desk-mounted bed](https://masto.hackers.town/@lmorchard/117808820418179250), [Miss Biscuits parked herself on a heating pad](https://masto.hackers.town/@lmorchard/117808905056935698), and [Cosmo found his own heated bed in my wife's office](https://masto.hackers.town/@lmorchard/117808912355039037).

<image-gallery>

<figure>

![A fluffy black cat curled asleep in a woven round perch atop a cat tree](c4cee9f1102e.jpg)
<figcaption>Minnaloushe in voidmode</figcaption>
</figure>

<figure>

![A ginger and white cat resting its head near a green plush pea pod toy on a rug](429f23b64d6e.jpg)
<figcaption>Cosmo and his peas</figcaption>
</figure>

<figure>

![A fluffy gray cat with green eyes resting on a towel next to a patterned rug](6bab3d6c3aea.jpg)
<figcaption>Miss Biscuit holding down the floor</figcaption>
</figure>

<figure>

![A black cat with a red collar resting contentedly in a soft light-gray desk-mounted bed](3a337cf9bc70.jpg)
<figcaption>Minnaloushe approves of his desk bed</figcaption>
</figure>

<figure>

![A fluffy gray cat with green eyes resting sleepily on a patterned blanket](d397f52a3e94.jpg)
<figcaption>Miss Biscuits on her heating pad</figcaption>
</figure>

<figure>

![A ginger and white cat curled up asleep in a plush brown pet bed](d05a3edab49d.jpg)
<figcaption>Cosmo Kitten, warm at last</figcaption>
</figure>

</image-gallery>

## Spicy pillow

Midweek, I looked down at my bench laptop and thought: *Hmm, why is this trackpad taller than usual?* I cracked it open—easy to do because it's a Dell—and was greeted by a [puffed-up battery pack](https://masto.hackers.town/@lmorchard/117794483218405897):

<figure>

![A hand holding a dangerously swollen black laptop battery against a cluttered electronics workbench](6fa65678c8a8.jpg)
<figcaption>Mmm, filthy spicy laptop pillow</figcaption>
</figure>

The irony is that [just the previous weekend](https://masto.hackers.town/@lmorchard/117796645737198260), I had set this machine to cap its charge at 60% specifically to preserve the battery, since it lives permanently plugged into the wall. Clearly the cells took that personally.

I extracted it without puncturing anything, carried it outside like a Claymore mine, and reassembled the machine battery-free. It's now truly bench-tethered, but at least it's less likely to burst into flames at 3 AM. I think they still sell these batteries on Amazon, so I'll probably get around to replacing that as a project over holiday PTO.

## Unbending my Wookie

Last week closed with [crumbling the thermistor wires](https://blog.lmorchard.com/2026/12/11/w50/) on the Prusa MK4S while clearing a nozzle clog. This week was the comedy sequel.

On Monday, the parts package from the local 3D print shop arrived. I tore into it with excitement, [only to discover they had shipped just the heating element but not the thermistor or hotend block](https://masto.hackers.town/@lmorchard/117787495491160663).

By Tuesday night, round two arrived with the correct parts. I rebuilt the hotend, ran the calibration routine, and cheered as [a Benchy took shape](https://masto.hackers.town/@lmorchard/117794530113521852):

<figure>

![A yellow 3D-printed Benchy boat nearing completion inside an enclosed Prusa MK4S printer](9d54bc393257.jpg)
<figcaption>Go lil Benchy, go</figcaption>
</figure>

Naturally, the machine immediately found new ways to misbehave after I got cocky and attempted a full bed of cups, which [promptly made a mess](https://masto.hackers.town/@lmorchard/117796611723437895):

<figure>

![Tangled black filament webbing spread across the Prusa print bed after a failed print](393e65d581c9.jpg)
<figcaption>Flew too close to the sun, here</figcaption>
</figure>

[The culprit turned out to be the cereal containers](https://masto.hackers.town/@lmorchard/117800639820535048) I use as budget spool dry boxes: the filament spool was roughly two millimeters too tall to spin freely.

So, when I clamped the lid down tight and air-tight, it clamped the spool in place and starved the extruder:

<figure>

![A spool of black 3D printer filament stored inside a clear plastic cereal storage container on a wire shelf](73c32aa1ca3b.jpg)
<figcaption>Cereal dispenser turned impromptu filament clamp</figcaption>
</figure>

Then, [the PTFE filament tube coupler unscrewed itself entirely](https://masto.hackers.town/@lmorchard/117803307178606027) from the top of the nextruder in the middle of the next attempted print.

<figure>

![Overhead view of the Prusa MK4S printing a yellow cylinder with the PTFE tube loose](e86e4d0faaa3.png)
<figcaption>That coupler is definitely supposed to stay screwed in</figcaption>
</figure>

Still, persistence paid off. And I was able to make a delivery to Minnaloushe, who had been impatiently waiting for additional cat grass planters. By Thursday morning, the job was complete, and [he immediately posted up beside the canisters](https://masto.hackers.town/@lmorchard/117802369961657090) to supervise the assembly:

<figure>

![A black cat with green eyes and a plaid collar sitting on a kitchen counter next to two freshly printed cylindrical containers](f96de18fbd09.jpg)
<figcaption>He knows who and what these are for</figcaption>
</figure>

## Outposts

Over the weekend, I put some concentrated effort into [taming my sprawling cluster of personal websites](https://masto.hackers.town/@lmorchard/117775007302959727) into a coherent "outpost network" anchored at [lmorchard.com](https://lmorchard.com/):

<image-gallery>

<figure>

![Screenshot of the refreshed lmorchard.com homepage featuring links to outposts and recent projects](3b2ef448345b.png)
<figcaption>The central hub at lmorchard.com</figcaption>
</figure>

<figure>

![Screenshot of the links outpost showing recent shared bookmarks](dc8646928d04.png)
<figcaption>Recent link shares</figcaption>
</figure>

<figure>

![Screenshot of the dark-themed mixtapes page](a75f0fbcbb51.png)
<figcaption>Mixtapes archive</figcaption>
</figure>

<figure>

![Screenshot of the wishlist site listing hardware items and 3D printing supplies](982764fc9751.png)
<figcaption>Public wishlist</figcaption>
</figure>

</image-gallery>

[Everything across this setup is a static generated site now](https://masto.hackers.town/@lmorchard/117775025428739659). A fleet of small Go CLI tools runs in Docker containers on my basement server, generating flat HTML and pushing updates out to a cheap $12/year VPS over rsync.

I should blog at some point about this whole thing I've got going with bespoke static site generators now. These sites are all thoroughly hardened against my ADHD habit of wandering away from infrastructure for six months at a time: if a container crashes or I trip over the home server's power cable, the public sites simply stay frozen at their last build without throwing 500 errors.

I also added [YouTube subscription support to my Feedspool installation](https://masto.hackers.town/@lmorchard/117775143035293574):

<image-gallery>

<figure>

![Dark-themed YouTube subscription feed showing videos from creators](e54767ca4682.png)
<figcaption>Feedspool YouTube subscriptions view</figcaption>
</figure>

<figure>

![A YouTube video playing in a pop-up window within Feedspool](1c74b16464cb.png)
<figcaption>Watching without the recommendation algorithm</figcaption>
</figure>

</image-gallery>

I hate YouTube's algorithmic homepage. It buries creators I follow while surfacing ragebait I never asked for.

Exporting my subscriptions into an OPML file and pulling the channel RSS feeds into [feedspool.lmorchard.com/youtube/](https://feedspool.lmorchard.com/youtube/) brings back a chronological browsing flow that I've missed on YouTube.

## Pond bandit returns

Our backyard raccoon visitor, the pond bandit himself, [showed up hours earlier than usual](https://masto.hackers.town/@lmorchard/117788721040417997) one night, toppling the fountain again.

<figure>
<video controls loop muted playsinline style="max-width: 100%; border-radius: 8px;">
  <source src="c67cd6b2b14f.mp4" type="video/mp4">
</video>
<figcaption>Neighborhood raccoon on early patrol</figcaption>
</figure>

## Miscellanea

A collection of bookmarks, videos, and reading from the week:

<div class="weeknote-miscellanea">

- **The $300 CPAP interception dongle**: While looking into software to inspect my CPAP data, I stumbled across a vendor selling [a $300 hardware dongle disguised as an SD card](https://masto.hackers.town/@lmorchard/117788785594343748) that intercepts and wirelessly exfiltrates device telemetry:

  <figure>

![A ResMed CPAP machine with a data logger accessory attached to the side](dea44ee4ee60.jpg)
</figure>


- **Demoscene keygens in your CLI**: The maintainer of `oh-my-pi` pushed a 2026 Wrapped recap feature [styled after classic demoscene cracktros](https://github.com/can1357/oh-my-pi/commit/366a505cb84e17ef8aa79daefaea300d6e3f6617#diff-148fccafb504ec5380d2e399ba7de853914a61d27439cc15ab56f3cdb8d9545a), complete with an ANSI scroller and a real music tracker playing a keygen tune in your terminal prompt.

- **Speedrunning the Great Underground Empire**: Andrew Plotkin wrote a wonderful breakdown of [how someone managed to speedrun Zork I](https://blog.zarfhome.com/2026/12/zork-speedrun). I had never even contemplated speedrunning a 1980 text adventure. Apparently you can manipulate the RNG via careful capitalization changes in the commands you enter? Wild.

- **Late-night scrap robot fighting**: I made the tactical mistake of staying up until 1 AM on a school night playing [SCRAPSCRAP on Steam](https://store.steampowered.com/app/5279840/SCRAPSCRAP/). You play as a scrap metal robot wandering around punching junk. Head empty, compactor full.

- **Random maze generation, accelerated**: The 8-Bit Guy revisited his classic Commodore 64 maze routines with [an exploration of faster random maze drawing](https://www.youtube.com/watch?v=cPZdKogq63k), comparing machine code implementations with vintage BASIC. This is the thing that inspired the background pattern on this and all my other little sites:

  <youtube-embed video-id="cPZdKogq63k" thumbnail="ac16f4a4bf20.jpg"></youtube-embed>


- **The Engelbart keyset lives**: Ken Shirriff wired up [an original Douglas Engelbart five-key chord keyset to a modern Mac](https://www.youtube.com/watch?v=DpshKBKt_os), walking through the serial decode logic and the surprisingly steep muscle memory curve.

- **Building your own acoustic reverb**: Moritz Klein documented an analog circuit design that [turns ordinary rooms into lush reverb chambers](https://www.youtube.com/watch?v=Nat7S3OKDV0), showing the op-amp math behind believable spatial delay.

- **A Negroni for Pessimists**: Anders Erickson mixed [Eeyore's Requiem](https://www.youtube.com/watch?v=V3QXPFYeoH0), an unapologetically bitter Negroni variation featuring Cynar, Fernet-Branca, and Campari. A cocktail with that much herbal malice feels suited for mid-December.

- **50 things to put on your personal site**: Cassidy Williams assembled [a delightful checklist of quirky ideas for personal websites](https://cassidoo.co/post/things-to-do-on-your-website/). A good reminder that the web is allowed to be weird, interactive, and completely unoptimized for conversion funnels.

- **Feed reader anxiety**: Dynomight wrote an insightful essay on [how modern RSS readers create inbox stress](https://dynomight.net/feed-readers/), dissecting the psychological difference between stream browsing and unread counter guilt.

- **Heavy rotation**: A darker winter mix accompanied the shop this week: Lykke Li's ["Gunshot"](https://open.spotify.com/track/5mSjJvTv9l5X2CblEa2ehN), Yeah Yeah Yeahs' ["Spitting Off the Edge of the World"](https://open.spotify.com/track/0JX23XA8E7aN1Chj32kgVn), AURORA's ["Winter Bird"](https://open.spotify.com/track/6aZ9RVo3TBNrTwLCZE9g6d) and ["Running with the Wolves"](https://open.spotify.com/track/7uJqcrNhQ4hnJ2BoUNwuNg), Heilung's ["Anoana"](https://open.spotify.com/track/7d2rQLQJ015Pb8ON6Pnaz6), Ride's ["Vapour Trail"](https://open.spotify.com/track/2x4LR05evVhX84LwW4uGGC), Clan of Xymox's ["Jasmine And Rose"](https://open.spotify.com/track/2C12pNOTjJBPeM6e7aJ0LJ), and Killing Joke's ["The Death & Resurrection Show"](https://open.spotify.com/track/1YhZbKOU47hnRb2q8LOHKH).

</div>

And that wraps up Week 51. Next week brings the winter solstice, a fresh batch of sprouted cat grass, and hopefully a complete absence of swelling lithium batteries on the workbench.
