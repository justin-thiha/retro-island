# Frame time with three players

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Measures how long a frame takes in one page while three players share a room, so a change to what the world draws can be compared before and after.

## Driving it with verify.mjs

- Joins Ana, Ben and Cal as in `house-head.md`, with Ana in the orbit view framing the other two.
- Records requestAnimationFrame gaps in Ana's page for five 5 s windows and reports the median of their means and of their 95th percentiles, with the machine's one-minute load average. `a-orbit.png` shows what was drawn.
- No pass threshold: the number is for comparison. Run it on both builds back to back, since SwiftShader frame time tracks machine load.
