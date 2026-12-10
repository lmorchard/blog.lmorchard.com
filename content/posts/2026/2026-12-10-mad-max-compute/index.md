---
title: Scavenging Compute from the Basement Hoard
date: 2026-12-10 12:55:00 -0800
draft: false
type: entry
thumbnail: basement-shelves-dithered.png
tags:
  - homelab
  - linux
  - ai
  - agents
  - hardware
  - ssh
  - podman
  - craft
---

**TL;DR**: My local AI agent lives in a tiny cage. When it needs to compile or run tests, renting cloud boxes is silly when the basement is full of old hardware. Rather than torturing rescue laptops with Kubernetes, I built an agentless scavenger pattern: borrowing burst cycles over SSH in throwaway containers with zero daemons or cloud rent.

<!--more-->

<nav role="navigation" class="table-of-contents"></nav>

## Agent in a cage

[My personal agent](https://github.com/lmorchard/decafclaw) lives in a cage, very much on purpose.

When I first started tinkering with agents like [OpenClaw](https://blog.lmorchard.com/2026/03/20/tabstack-openclaw/), my feeds were full of tools going [rampant](https://marathongame.fandom.com/wiki/Rampancy)—spinning out of control, eating disk space, or wreaking havoc across people's personal files. Like that [story of an agent vaporizing the inbox of Meta's Director of Safety and Alignment](https://entropytown.com/articles/2026-03-12-openclaw-sandbox/) when asked to help tidy up unread messages (oops!).

I figured most of that was hype and user error, but still: I didn't want an eager stochastic parrot on hallucinogens running around with the keys to all my stuff. I wanted to keep my agent in a playpen where I could watch what it actually touched, and only grant more as trust and guardrails earned them.

So, it runs 24/7 on a headless Linux virtual machine in my basement, hosted on a quiet PC running [Proxmox VE](https://www.proxmox.com/en/proxmox-virtual-environment/overview). I've given it four virtual CPU cores and roughly 4GB of RAM. For the quiet, day-to-day—reading feeds, summarizing notes, organizing logs, and poking at small scripts—this is plenty.

But, as soon as I ask it to do real coding work with worktrees and tests and builds, the playpen gets cramped.

The usual answer to this: open your wallet. Spin up an ephemeral devbox on Google Cloud or AWS. Rent a 16-core cloud VM with 64GB of RAM. I looked at off-the-shelf remote sandbox tools, but nothing seemed quite right. And besides, it's not like we don't have compute at home.

## Basement hoard

If you look at the [r/homelab](https://www.reddit.com/r/homelab/) subreddit or YouTube tech influencers, "homelab" has largely been captured by enterprise datacenter cosplay: 42U racks, patch panels, blue blinkenlights, 10-gigabit fiber runs, and screaming 1U rack servers drawing half a kilowatt to serve Plex.

There's a middle path between that and the cloud. That reminds me of this thing my friends at [Telepath](https://telepath.com) built: a mini-rack that sits on a desk they call [The Alto](https://x.com/stlhood/status/2108653717394452548). In that rack is an Nvidia DGX Spark and an AMD Strix Halo running local models, a Dell Optiplex for the agent and app layer, and a KVM switch at the top so one keyboard and one monitor can reach any of them.

<figure class="wide">

![A black DeskPi mini rack with a Telepath logo, holding a 4x1 KVM switch, an AMD Strix Halo system, a Dell Optiplex, and an Nvidia DGX Spark](./alto.jpg)
<figcaption>The Telepath Alto: the homelab I'd build if I were starting over with money and patience instead of a basement and a hoarding problem. <em>Photo: Telepath</em></figcaption>
</figure>

So, that's really cool. But, that's not what I have. I'm a hardware hoarder, so what I've got is a couple of wire shelves holding a twenty-year accumulation of almost literal trash that still mostly powers up. Other than disposing of spicy pillows, throwing working hardware into an e-waste bin feels like an ethical failure.

But a machine that only powers up isn't doing work. If I'm going to keep the hoard, it needs to earn its shelf space.

<figure class="wide">

![A wire rack in a basement with computers, Synology NAS, network switch, and yellow Ethernet drop cable](./basement-shelves-dithered.png)
<figcaption>The "petting zoo" on wire shelves: a patchwork of rescued gaming rigs, NAS, and UPS batteries under the copper plumbing.</figcaption>
</figure>

There’s my desktop gaming PC (`mandelbrot3`), which I [banished to the basement](https://blog.lmorchard.com/2026/08/28/w35/) back in August because its fans sounded like a jet engine during couch time. Now, it streams games upstairs over [Sunshine](https://app.lizardbyte.dev/Sunshine/) and [Moonlight](https://moonlight-stream.org/). But, 90% of the day and night, an 8-core Ryzen 7 CPU and 64GB of DDR4 RAM sit completely idle.

Beside it sits `myriad`, the grand-dad gaming PC to `mandelbrot3`. It's an ancient, black Thermaltake cube with a 10-year-old Intel CPU and 16GB of DDR3 RAM. It runs Proxmox, functioning as the workhorse for half my home services. It's slow, stubborn, reliable, but not something you task with a big Rust compile if you don't have to.

Upstairs in my office is `portia`, a shiny-new MacBook Pro M5 Max packing 64GB of unified memory and massive memory bandwidth. On the couch is `mordecai`, my previous work MacBook, pushing 6 years of age. Down by the 3D printer sits `underberg`, a 12-year-old Dell XPS laptop running [Linux Mint](https://linuxmint.com/) that I use as a workshop terminal. And over in the corner is `synobian`, an always-on NAS that handles backups and Plex.

And that's not even getting into the stack of even older laptops sitting in a plastic bin that I haven't powered up since the Obama administration.

<figure class="wide">

![A plastic storage bin packed with old rescue laptops](./laptop-bin-dithered.png)
<figcaption>The backup reserve: laptops awaiting their next useful life.</figcaption>
</figure>

Along the opposite wall sits the truly elder council: an Apple //e, a Commodore 64, an Amiga, and an Atari 800 paired with vintage CRTs. For about five minutes, I genuinely wondered what it would take to enlist 64 kilobytes of RAM and a 1 MHz 6502 into modern service. Okay, maybe that's a step too far.

<figure class="wide">

![A row of vintage microcomputers including an Amiga, Commodore 64, Apple IIe, and Atari 800 with CRT monitors on desks](./retro-hoard-dithered.png)
<figcaption>The elder council: an Amiga, Commodore 64, Apple //e, and Atari 800. Sadly, cross-compiling rootless Podman to 6502 machine code remains out of scope.</figcaption>
</figure>

## Feedlot vs. petting zoo

Anyway, an early thought I had was this: *"I'll just install [Kubernetes](https://kubernetes.io/)! Or maybe [Nomad](https://www.nomadproject.io/)! I’ll knit all these machines into a seamless personal compute cluster!"*

For years, I've heard about [**"cattle, not pets."**](https://cloudscaling.com/blog/cloud-computing/the-history-of-pets-vs-cattle/) Don't name your servers. Don't bond with them. And, I guess, that’s a fine philosophy if you’re renting a thousand identical EC2 instances with a corporate credit card. But my basement is not an industrial feedlot. It's a petting zoo of rescues.

Every single machine in the house has a name, an origin story, and distinct behavioral quirks. This is where Kubernetes sputters.

## Borrowing from Ansible

<pull-quote>

I've seen TikToks of raccoons burrowing into drywall.

</pull-quote>

There is an obvious irony here.

I built the four-gigabyte cage specifically to keep my agent quarantined away from my digital life. And my grand solution to its claustrophobia was... to hand it the SSH keys to every still-viable workstation, laptop, and GPU in the house.

That kinda sounds like handing a neighborhood raccoon a copy of my house keys. Might be cute at first, but I've seen TikToks of them burrowing into drywall.

The trick is that giving an agent access to a fleet doesn't have to mean handing it a free jackhammer. If you design a decent boundary, you can expand horsepower while actually *tightening* the leash. Rather than give the agent my personal credentials, I created a boundary where the worker has no authority to abuse.

Instead of forcing daemons and cluster agents onto these machines, I borrowed an idea from [Ansible](https://www.ansible.com/): **agentless orchestration driven purely over SSH.**

I built [a `scavenger` skill](https://github.com/lmorchard/decafclaw/tree/main/contrib/skills/scavenger) for my agent with a few strict rules:

First, **zero background daemons**. No Kubernetes kubelets, no persistent runner processes. If a machine is awake, OpenSSH is all it needs.

Second, **account isolation**. Giving an AI agent raw SSH access as my primary user account is bad. So every node has a dedicated, low-privilege `scavenger` service account with no sudo rights and a mode `0700` home directory (`/home/scavenger` or `/Users/scavenger`). The controller connects using a single, dedicated SSH keypair (`~/.ssh/id_ed25519_scavenger`).

Third, **ephemeral plumbing**. When the agent needs to run a one-shot job (like a test suite or compiler check), it executes a clean, deterministic pipeline in under 1.5 seconds:

<figure class="fullwidth">
<mermaid-diagram>
sequenceDiagram
    autonumber
    participant Agent as DecafClaw (VM 302)
    participant Host as Target Host (scavenger)
    participant Workdir as Ephemeral /tmp
    participant Container as Rootless Container
<pre><code>Agent-&gt;&gt;Host: Probe eligibility (AC power, load, hold flags)
Host--&gt;&gt;Agent: Eligible (Ready)
Agent-&gt;&gt;Host: Stream `git bundle create - HEAD` over SSH stdin
Host-&gt;&gt;Workdir: Unpack bundle into disposable directory
Host-&gt;&gt;Container: Spawn `podman/docker run --rm -v /tmp:...`
Container-&gt;&gt;Container: Execute build / test suite
Container--&gt;&gt;Host: Exit status &amp; diffs
Host--&gt;&gt;Agent: Stream stdout/stderr
Host-&gt;&gt;Workdir: `trap EXIT` wipes /tmp directory
Note over Host: Zero persistent footprint</code></pre></mermaid-diagram>
</figure>

The entire round-trip—bundle transfer, clone, container launch, execution, and teardown—takes under 1.5 seconds, leaving zero footprint on the host.

Finally, **courtesy guards and "gaming mode"**. Because these machines are shared with humans (i.e. me), the runner checks before dispatching:

- **The Battery Guard:** For laptops, the runner probes power state (`pmset -g batt` on macOS or `/sys/class/power_supply` on Linux). If unplugged and running on battery, it's automatically disqualified. The agent is never allowed to drain my battery while I'm puttering on the couch.
- **The "Gaming Mode" Hold Flag:** Sometimes I want to sit down and play [*Clive Barker's Hellraiser: Revival*](https://store.steampowered.com/app/1551980/Clive_Barkers_Hellraiser_Revival/) or [*World of Warcraft*](https://worldofwarcraft.blizzard.com/). I set up a little `gaming-mode.sh` script on the desktop that temporarily shuts down background AI units and drops a `.scavenger-hold` sentinel file that the scavenger runner looks for to detect that the machine is currently off-limits.

## Yielding to misfits

Because I'm not trying to force every node into an identical container shape, I can take advantage of each machine's specific hardware quirks.

<pull-quote class="left">

Not terrible for a pre-COVID GPU.

</pull-quote>

Leaving the desktop gaming PC at idle 24/7 is a waste of power, so it stays asleep until the runner broadcasts a [Wake-on-LAN](https://en.wikipedia.org/wiki/Wake-on-LAN) packet to the subnet. It springs awake in about five seconds.

Running Bazzite Linux with an AMD Radeon RX 5700 XT, my agent can pass the GPU directly into rootless Podman with Mesa RADV [Vulkan](https://www.vulkan.org/) drivers to run local [Qwen 2.5 7B](https://qwenlm.github.io/blog/qwen2.5/) models at a not-entirely-useless rate of tokens per second—100% offloaded into GPU VRAM—without touching the host OS. Not terrible for a pre-COVID GPU.

Upstairs, MacBooks have a feature called **DarkWake** (`pmset -a womp 1`). When plugged into MagSafe power with the lid closed, receiving a network wake packet wakes the CPU and networking headlessly—the screen stays completely black. The machine comes online over [Tailscale](https://tailscale.com/), runs the job, and drifts quietly back to sleep when done.

And because Docker Desktop on macOS cannot access Apple's Metal GPU drivers, machine learning workloads execute *natively* under the Darwin `scavenger` account using `uv` and [MLX](https://github.com/ml-explore/mlx)—getting full, fast access to the M5 Max GPU and unified memory, while remaining strictly locked inside `/Users/scavenger`.

## Warm reservations

One-shot ephemeral runs are great for unit tests. But when I set an autonomous coding agent like [OpenCode](https://github.com/opencode-ai/opencode) to work on an issue queue, re-downloading dependencies and compiling from scratch on every turn is wasteful.

To handle multi-turn work, I added **Environment Reservations**. The agent can request a warm environment with a TTL. On container hosts, this creates a named volume that holds `node_modules/` or compiler caches across turns. Commands run with sub-second launch latency via `docker exec` / `podman exec`. Every container carries an expiration timestamp, and an automated reaper scrubs abandoned leases when the timer expires.

I now regularly triage a handful of issues on a GitHub Project board before bed, kick off an unattended burndown inside a Scavenger container on the basement gaming rig or the workshop laptop, and go to sleep.

Waking up to a pile of decent PRs created on residential hardware that cost near-zero dollars in compute is wild. It turns an idle gaming PC and a retired laptop into an overnight software kitchen.

## Sovereign compute

Back in October, Sam Altman was on the Cheeky Pint podcast talking about the DRAM shortage, and [he said this](https://www.xda-developers.com/sam-altman-says-its-quite-terrible-that-people-have-ram-in-their-pcs-during-a-shortage/):

> From a global allocation perspective, actually, it's quite terrible to have everybody have a bunch of the world's limited supply of DRAM sitting in their own computer, and being used maybe 5% of the time. Like, you want maximum utilization in the cloud if you're trying to deal with this very supply constrained environment. And somehow many people's intuition is the opposite of that.

Nilay Patel and the Decoder crew went at this more directly than I will — the segment is literally titled [Sam Altman doesn't understand why we use computers](https://www.youtube.com/watch?v=hC6Py_zAem8):

<youtube-embed video-id="hC6Py_zAem8" title="Sam Altman doesn't understand why we use computers" thumbnail="nilay-altman.jpg"></youtube-embed>

Like Nilay Patel says, efficiency isn't the only important thing. Nobody buys a generator because it's cheaper than buying power from the utility. You buy one because the grid goes down sometimes, and when that happens, the efficiency is worth exactly nothing to you. Folks who maintain a generator for the one bad week a decade are, strictly speaking, wasting money the other 99% of the time. They do it anyway. It's a different thing being optimized for.

There's a freedom in not needing anyone's permission to keep your stuff working. So, I guess that made me look at my gaming PC and then at the rest of the hardware in my house. And I said, "Huh. Maybe I can make all this crap work harder."

I still think, when the speculative fog eventually burns off, what remains won't be the companies burning investor money on cloud API markups. It will be tinkerers running open-weight models and autonomous tools across whatever hardware they can scrounge up.

With a little thoughtful plumbing, some basic SSH hygiene, and respect for the quirks of each machine, I can turn a basement shelf of rescue silicon into a personal compute engine that costs pennies of electricity and answers only to me. The RAM is fine where it is.

If you want to try it on your own hoard, the [skill and its enrollment docs](https://github.com/lmorchard/decafclaw/tree/main/contrib/skills/scavenger) are in the DecafClaw repo.
