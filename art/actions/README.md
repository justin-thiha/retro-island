# Actions board hand-off

How the "Agree actions" and "Retro finished" board screens look. They are one summit scene: flags planted on snow terraces under a dusk-ready sky, a beacon, a decorative crew, a "Next facilitator" paper, and a capture box at the top. Finishing lights the beacon, plays a short celebration and shows the printed notes.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/actions/lab.html`. The maintainer approved it on 20 December 2026.

## Source of truth

The look of the scene: the capture box with its kind row, the flag in each kind (furled draft on a tag, action cloth, a different experiment cloth, insight lantern), the snow terraces, the beacon and its glow, the compass, the edit form, the finished banner and the sheet that rolls out under the cloud with its Read all and Plain text buttons. Kinds and the nudge follow T90 and T93. Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- The control row under the scene (Teammate plants an action, Finish the retro, Player view, Facilitator view, Reset, On the summit, Reduced motion).
- The facilitator strip and the Finish and Close confirms drawn inside the scene. Downloads, Reopen, Close room, Spin and the next-facilitator pick stay in the command bar and drawer.
- The invented actions, crew names and colours, notes sections (`sections`, `plainNotes`) and files. The product reads the view and builds notes with `finishedNotes` and `printedNotes`.
- Hard-coded colours and Google Fonts. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts`.
- The crew's names and the lab's player and facilitator switch. The crew is decoration and stands for no one.

## Where the ticket differs from the lab

- The lab leaves out the styled report. The product keeps it in the finished state (`Report`, `data-report`) beside the printed notes as plain text.
- The lab's sheet shows its own sample notes. The product shows what `FinishedPanel` shows today plus T89's changes, the same for every viewer.
- The lab's celebration is drawn by script. The product builds it from CSS, under two seconds, skippable, and off under reduced motion and, once T67 and T71 exist, when the celebrations extra is off.
- The lab shows text left in the capture box at Finish as "Not planted". The product does the same for an open edit form too.
