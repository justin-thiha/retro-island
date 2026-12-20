# Motion and effects research

Research behind D22 and tickets T87 and T94 to T96, T71 and T79, gathered 18 December 2026. It covers how games make interactions feel good: timing, cards and reveals, the 3D world, group reveal moments, libraries, particle effects and stage transitions.

**Confidence marks.** Unmarked claims were read in the linked source. **[secondary]** means only coverage of the source was found. **[unverified]** means no source was found, or the figure is a community reconstruction. **[ours]** is a starting value chosen for this project, to be tuned in a lab. Frame counts assume 60 fps (1 frame is about 16.7 ms).

The tuned values live in `art/motion/motion.json` (from `art/motion/lab.html`) and, after T87, `art/motion/fx.json`. Where this document and those files disagree, the files win.

## 1. Timing

**Response thresholds.** Under 0.1 s feels like direct manipulation; under 1 s keeps the train of thought; past 10 s attention leaves ([Nielsen Norman Group](https://www.nngroup.com/articles/powers-of-10-time-scales-in-ux/)). Answer an input on the same frame, even if the full animation starts later.

**UI durations** ([NN/g, animation duration](https://www.nngroup.com/articles/animation-duration/)): about 100 ms for small feedback, 200 to 300 ms for a panel, up to 400 ms for a large move. At 500 ms motion starts to drag. Entering should take slightly longer than leaving.

| Event | Duration [ours] | Ease |
|---|---|---|
| Hover | 80 to 150 ms | `power2.out` |
| Press | 50 to 100 ms in, 150 to 250 ms release | `power2.out`, release `back.out(2)` |
| Confirm | 200 to 300 ms | `back.out(1.7)` |
| Panel in / out | 300 / 200 ms | `expo.out` / `power2.in` |
| Big payoff | 600 to 1200 ms, staged | timeline |

**Never block input on an animation.** Mark the contact frame and return control there; let follow-through play unless input interrupts it (Jonathan Cooper, *Game Anim*, [secondary](https://www.gamedeveloper.com/production/the-12-principles-of-animation-in-video-games)). Riot cut input-blocking time for common actions in Legends of Runeterra ([Riot](https://www.riotgames.com/en/news/bringing-features-life-legends-runeterra)). Animation runs beside the state change, never in front of it.

**Springs versus tweens.** Apple describes a spring by duration and bounce: mass 1, stiffness `(2π / duration)²`, damping `4π(1 − bounce) / duration`; bounce above about 0.4 starts to feel like a toy ([WWDC23, Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158/)). Use a spring for anything the user can interrupt or retarget (drag, hover, follow), because it keeps its velocity when the target moves; use a tween for one-shot authored beats. The motion lab demonstrates both.

**Hit-stop.** Smash Ultimate freezes both sides for `floor((damage × 0.65 + 6) × multipliers)` frames, capped at 30 ([SmashWiki](https://www.ssbwiki.com/Hitlag), community frame data). Sakurai: both actors freeze, the cap holds whatever the damage, and the frozen victim vibrates with a decaying shake ([Famitsu column, fan translation](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/)). A light hit is about 6 to 8 frames.

**Screenshake.** Eiserloh's trauma model: trauma in [0, 1], shake is trauma² or trauma³, driven by Perlin noise; in 3D use rotation only, translational shake is "VERY BAD"; "camera shake is like salt" ([GDC 2016 slides](https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing)). Xbox Accessibility Guideline 117 lists shake, bob and automatic camera moves as motion-sickness triggers ([XAG 117](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117)). D22 rules out camera shake for this game.

**How much juice.** Kao (2020, N = 3018): medium and high juice beat both none and extreme juice ([secondary](https://doi.org/10.1016/j.entcom.2020.100359)). Folmer Kelly's "Don't Juice It or Lose It" warns that indiscriminate polish costs context ([secondary](https://gamedeveloper.com/design/video-indies-resist-the-urge-to-juice-it-or-lose-it-)). Tier the feedback: routine actions get one or two layers, meaningful ones two or three, rare moments all of them.

## 2. Cards, reveals and counting

**Decaying wobble on state change.** Balatro's `juice_up(scale, rotation)` pops and wobbles a card on hover, select and score ([decompiled source mirror](https://git.jie65535.top/jie65535/Balatro/src/commit/471ff75954e137428449fdb0fe3b421c3c395452/blind.lua)). Community ports give the curves as scale `sin(50.8t)(1 − t)³` and rotation `sin(40.8t)(1 − t)²` **[unverified]**. One helper, called on every view change, does most of the work.

**Hover tilt and drag.** Cards lean toward the pointer and into their sideways velocity, trail the pointer slightly while dragged, and spring into their slot with a small overshoot; a shadow on the table shrinks as the card lifts ([Balatro tilt shader](https://godotshaders.com/shader/balatro-card-tilt/), [Hearthstone UI analysis](https://inanage.com/2013/08/29/hearthstones-ui/)). Values from one reimplementation **[unverified]**: lean 0.55° per px/frame capped at 18°.

**Reveal in discrete steps.** Hearthstone packs land face down and flip one by one; the art director credits the steps with the anticipation ([PC Gamer](https://pcgamer.com/behind-the-addictive-psychology-and-seductive-art-of-loot-boxes)). Its rarity glow before the flip does not carry over: any per-card cue before a reveal breaks D5. Marvel Snap staggers reveals rather than showing them at once ([GamesHub interview](https://www.gameshub.com/news/features/marvel-snap-designer-interview-kent-erik-hagman-smart-card-game-design-31692/)); here the order must say nothing, so it comes from a server shuffle with a fixed gap.

**Counting up.** Balatro hides the score preview so a hand stays dramatic and speeds up long scoring chains ([GMTK](https://gmtk.substack.com/p/balatros-cursed-design-problem), [AV Club](https://www.avclub.com/balatro-hones-the-art-of-making-numbers-go-up)). Peggle raises the pitch on each hit, locked to a scale in Peggle 2 ([patent](https://patents.google.com/patent/US8128476), [Audiokinetic](https://blog.audiokinetic.com/en/peggle-blast-peg-hits-and-the-music-system)). For vote tallies: hide totals until close, tick per vote on a rising pentatonic note, then reorder themes with a FLIP animation.

**Menus.** Persona 5 tuned menus frame by frame with posed 3D models and a single red accent, and its director admits they were hard to read at first ([Siliconera](https://www.siliconera.com/atlus-reveals-design-secrets-behind-persona-5s-distinctive-ui/)). Hades themes each menu's motion and sound to what it shows **[secondary]**. Celeste's effects are subtle and short-lived **[secondary]**, the right default for a work tool.

## 3. The 3D world and presence

**Movement.** Steering is the core feel; fast but not instant stops read as solid ([Swink, Game Feel](https://GamaSutra.com/design/game-feel-the-secret-ingredient), [Game Developer](https://gamedeveloper.com/design/platformer-controls-how-to-avoid-limpness-and-rigidity-feelings)). Alba's simple hop-and-skip gait carries personality ([Film Stories](https://filmstories.co.uk/features/how-we-made-alba-a-wildlife-adventure/)). Use `THREE.MathUtils.damp`, which is frame-rate independent, and drive bob from distance travelled, not time.

**Interaction prompts.** A far tell in the world (smoke, a flag), a near tell within a few metres (outline or glow), then a verb prompt close in; one prompt at a time for the nearest target; separate enter and exit radii so it does not flicker ([DePaul OGS](https://ogs.cdm.depaul.edu/?p=786), [Acagamic](https://medium.com/the-acagamic-tip-tuesday/the-acagamic-tip-tuesday-17-contextual-prompts-9d9fe0d13b13)).

**Camera.** John Nesky's "50 Game Camera Mistakes" ([GDC 2014](https://gdcvault.com/play/1020460/50-Camera), [notes](https://habr.com/en/post/272401)): never take control abruptly, cut rather than pan fast, keep a landmark in view after a cut, damp and lead slightly in the direction of travel.

**Presence.** Journey reduced communication to a single ping to cut toxicity ([Game Developer](https://gamedeveloper.com/design/how-i-journey-i-eliminated-online-toxicity-with-a-simple-ping)). Sky's social play is activity near others that makes you imagine their thoughts ([Game Developer](https://gamedeveloper.com/design/using-emotion-to-drive-social-play-in-i-sky-children-of-the-light-i-)). Under D5, no presence cue may fire because someone wrote a card.

## 4. Group reveal moments and anonymity

| Pattern | Seen in | Safe under D5? |
|---|---|---|
| Hold everything, reveal at once when time ends or all are done | Among Us voting, Kahoot | Yes |
| Host steps through items | Wavelength's GUESS button, Gartic Phone album [unverified] | Yes, if the order is a server shuffle |
| Category first, then the result | Mario Party bonus stars [unverified] | Yes, for themes |
| Answers judged without names, author named afterwards | Quiplash | Judging yes; naming no |
| Votes shown as grey icons | Among Us anonymous votes | Yes |
| Live "voted" or "typing" badge per player | Among Us, chat tools | No for anything tied to card content |

Sources: [Among Us voting](https://among-us.fandom.com/wiki/Voting), [Kahoot](https://support.kahoot.com/hc/en-us/articles/360039900153), [Quiplash analysis](https://medium.com/game-design-fundamentals/a-competitive-analysis-of-quiplash-dcb375fa1069), [Miro voting](https://help.miro.com/hc/articles/360017572274), [Parabol](https://www.parabol.co/resources/retrospective-meetings/). One retro tool shipped card shuffling because "sequential order can give away who is writing each card" ([EasyRetro](https://easyretro.featurebase.app/p/allow-facilitator-to-randomize-card-order-in-column-sequential-order-4)).

Rules that follow, all already in D5 or D22: shuffle on the server; give revealed cards fresh IDs; the same timing for every card; no per-author colour or entrance before authors are revealed; batch progress counts; hidden text never reaches the client. Overwatch kept its end-of-match vote as a shared "social moment" ([GamesRadar](https://www.gamesradar.com/how-overwatch-is-inspiring-good-sportsmanship-through-a-broken-feature)); keep such moments short and skippable by the facilitator.

## 5. Libraries (checked 18 December 2026)

| Need | Library | Licence | Notes |
|---|---|---|---|
| Authored timelines, both views | GSAP 3.15 with `@gsap/react` | Webflow standard no-charge licence, all plugins free, commercial use allowed | About 27 KB. Its clock can follow R3F's frame loop through `gsap.updateRoot` ([licence](https://gsap.com/standard-license)) |
| Continuous follow motion | maath `easing.damp*` | MIT | Already installed through drei; runs inside `useFrame` |
| Authored 3D particles | three.quarks 0.18 with `quarks.r3f` | MIT | Editor, flipbooks, trails, sub-emitters; `BatchedRenderer` batches systems that share a material ([repo](https://github.com/Alchemist0823/three.quarks)). Adopted only under D22's trigger |
| Board confetti | canvas-confetti 1.9 | ISC | About 4 KB, `disableForReducedMotion`, can run in a worker ([repo](https://github.com/catdad/canvas-confetti)) |
| Transition masks | gl-transitions | MIT | GLSL sources to port, not a runtime dependency ([repo](https://github.com/gl-transitions/gl-transitions)) |

Considered and not chosen: Theatre.js (no public release since May 2024, and `@theatre/r3f` requires R3F 8), `framer-motion-3d` (deprecated, broken on React 19), Motion's `motion/three` (a second frame loop beside R3F's), react-spring (a third animation model), wawa-vfx (stale since September 2025), three-nebula (its one-draw renderer is WebGPU only), tsParticles (about five times canvas-confetti's size for one-shot confetti).

Stack notes from `main`: three 0.186, R3F 9.8, React 19.3, postprocessing 6.39 is installed but unused. `InkHull` renders the frame itself from a priority-1 frame callback, so a postprocessing composer has no place to slot in; full-screen transitions use a quad or the existing `data-fade` overlay. Materials that mount late compile on first use, so every effect material is prewarmed in `ShaderWarmup`.

## 6. Particle effects

**Shape of an effect.** Short anticipation, a peak inside the first quarter of the lifespan, then a fast dissipation; lingering particles cost overdraw (League of Legends VFX style guide, via [VFX Apprentice](https://www.vfxapprentice.com/blog/10-league-of-legends-vfx-design-tips)). About 0.25 s makes an effect noticeable ([VFX doc](https://vfxdoc.readthedocs.io/en/latest/vfx/authoringvfx/)). Vary size, speed and rhythm in three bands; fast debris slows under drag and gravity. Stagger layers slightly: flash, shape, debris, smoke ([80.lv](https://80.lv/articles/vfx-for-games-explained/)).

**Shape and value.** The primary element has the clearest silhouette and the highest value; the top value is saved for the instant flash; one saturated accent on small highlights only (VFX Apprentice, above). Readability beats theme ([Riot](https://www.leagueoflegends.com/en-us/news/dev/dev-behind-the-scenes-of-vfx-updates/)).

**Spawn.** A poof of toon spheres pushed outward by noise and clipped away with a threshold instead of fading, so it stays opaque and takes the ink outline ([stylised explosions devlog](https://quirkbit.itch.io/adrift-arena/devlog/122433/creating-stylised-explosions)). Stars with about 2x lifetime variation that pulse before vanishing ([Genshin star analysis](https://zenn.dev/kurie/articles/c06bdd7728db12)). Ground ring and squash-pop values [ours]: ring 0 to 1 over 0.25 s with alpha in three steps; squash-pop 0, 1.15, 0.95, 1 over 0.3 s.

**Impact.** A flash lerped to the palette's lightest colour (multiplying a colour cannot reach white, and editing a shared material flashes every copy: [notes](https://uhiyama-lab.com/en/notes/unity/unity-game-feel-hit-feedback/)); sparks stretched along velocity; a ground ring; debris that bounces ([Zelda-style combat VFX](https://80.lv/articles/creating-stylized-combat-vfx-in-the-zelda-style/)).

**Break.** Pre-fracture a known object into 6 to 12 chunks [ours] with darker inner faces; on break swap the mesh for its chunks, launch them under gravity and shrink each to nothing over about 0.4 s rather than fading, so outlines stay clean. `ConvexObjectBreaker` cuts only with planes and drops materials ([three.js docs](https://threejs.org/docs/pages/ConvexObjectBreaker.html)).

**Toon techniques.** Alpha erosion (`discard` below a noise threshold driven by age) instead of fading ([VFX doc](https://vfxdoc.readthedocs.io/en/latest/shaders/alpha-erosion/)); puffs that write depth so the existing ink pass outlines them ([cartoon smoke, SIGGRAPH 2004 poster](https://history.siggraph.org/wp-content/uploads/2023/01/2004-Poster-026-Mcguire_Real-Time-Cartoon-Rendering-of-Smoke.pdf)); flames on the no-ink layer, as `look.json` requires; additive blending only for flame and spark cores, because on a pastel scene it burns to white.

**Budgets** [ours]: small impact 8 to 16 particles, spawn 20 to 40, break 12 chunks plus 20 dust, celebration 60 to 120, global pool about 1,000. Overdraw grows with layers times covered pixels; shrink particles near the camera and give dead instances scale 0 ([Unreal particle optimisation](https://docs.unrealengine.com/4.27/RenderingAndGraphics/ParticleSystems/Optimization)).

**Flashing.** No more than 3 flashes in any one second, and avoid saturated red full-screen colour ([WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)).

## 7. Stage transitions

| Transition | What it says | Source |
|---|---|---|
| Iris out on the player (Super Mario World, Looney Tunes) | A chapter ends | [MarioWiki](https://www.mariowiki.com/Iris_Out) |
| Patterned battle wipes (Pokémon) | The mode changes | [Simões shader study](https://guilhermesimoes.github.io/blog/shaders-case-study-pokemon-battles-part-2) |
| Flip-screen scroll (Zelda) | New place, same mode | [gridbugs](https://gridbugs.nfshost.com/zelda-screen-transitions-are-undefined-behaviour/) |
| No transition (Chrono Trigger battles, Link's Awakening remake) | Continuity | [Game Developer](https://gamedeveloper.com/design/-i-chrono-trigger-i-s-design-secrets), [GamingBolt](https://gamingbolt.com/the-legend-of-zelda-links-awakening-series-producer-explains-seamless-movement/amp) |
| Global arrival cutscene (Animal Crossing) | Someone joined; players found it annoying | [Vice](https://vice.com/en/article/4ag84j/animal-crossing-has-an-unskippable-cutscene-that-is-making-me-hate-my-visitors) |
| Forced regroup behind a splash (Among Us meeting) | One person called a mode change | [Screen Rant](https://screenrant.com/among-us-best-settings-number-emergency-meetings-zero/) |

**Timing.** Cover, swap state at full cover, reveal: a round trip of about 0.6 to 1 s [ours]. Ease in to cover, ease out to reveal. One sting per transition type, timed to the close, as Mario pairs the iris with its goal jingle ([MarioWiki](https://www.mariowiki.com/GOAL_Wipe)).

**Comfort.** One cover and reveal is one flash pair, within WCAG 2.3.1. Never fly the camera on a phase change. A blink over a position jump reduces vection compared with flying ([Meta locomotion guidance](https://developers.meta.com/horizon/design/locomotion-comfort-usability/)). Reduced motion gets a short fade or a cut ([WCAG 2.3.3](https://w3.org/WAI/WCAG21/Understanding/animation-from-interactions), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Media_Queries/Using_media_queries_for_accessibility)).

**Multiplayer.** A phase change is global, so everyone gets the same cover on the same view change; a station teleport is personal. Keep the global cover short, never block movement or text input under it, name the new phase in text, and let a late joiner skip it.

**Implementation.** One shader, many masks:

```glsl
float p = uProgress * (1.0 + 2.0 * uSoftness) - uSoftness;
float cover = 1.0 - smoothstep(p - uSoftness, p + uSoftness, texture2D(uMask, vUv).r);
gl_FragColor = vec4(uColor, cover);
```

The remap is the one three.js uses in its crossfade example ([discussion](https://discourse.threejs.org/t/question-regarding-crossfading-scenes-example/27973.md)). Masks are greyscale (black covers first), loaded with `NoColorSpace`, 16-bit or dithered to avoid banding, aspect-corrected or procedural. For the toon look, a stepped edge and shapes from the island (leaves, clouds, a flame). three.js's `RenderTransitionPass` blends two scenes and would render both; one world needs only a cover.

## 8. Gaps

No published frame data was found for A Short Hike, Animal Crossing, Hollow Knight, Ori or Hades effects, Persona 5 transition timings, Jackbox or Mario Party reveal timings, or three.quarks burst emitters. The best primary sources still to watch: Adam Robinson-Yu's A Short Hike postmortem and David Rosen's "An Indie Approach to Procedural Animation" (GDC 2014).
