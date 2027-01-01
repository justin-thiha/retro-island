# Review board hand-off

How the "Review previous actions" board screen looks. It is a signpost trail: one numbered post per action from last retro, climbing to the summit, with the selected post's full text, owner, due and marks under the scene. Done topples a post; Still relevant and Re-scope raise a draft flag at the summit.

- `lab.html`: the look-dev page. Run `npm run dev` and open `/art/review/lab.html`. The maintainer approved it on 20 December 2026. It opens part way through the walk with eight posts; the Actions field goes from 0 to 12.

## Source of truth

The look of the trail and its props: how posts are laid out in rows and climb to the summit, the post, plank and flag art, the stones and sun that mark progress, the tray with its count line, previous and next buttons and the three mark buttons, the hint a post leans toward when its button is hovered, and the 390 px layout where a post shows only its number and mark. The words for the marks and their notes come from the lab too, except where the product must differ (see below). Build to these; never restyle in code.

## Lab scaffolding

Not to be copied into the product:

- The control row under the scene (Teammate marks one, Room marks the rest, Reset, Actions, Another phase is open, Reduced motion). The product has real teammates, and "Another phase is open" stands for `can(view, 'previous/mark')` being false, which disables the mark buttons.
- The invented actions, owners and dates, and the lab's own `status` objects. The product reads `PreviousAction` and `PrevStatus` from the view.
- Hard-coded colours and Google Fonts. The product takes colours from `art/island/look.json` through `src/world/look/palette.ts`.
- The lab's re-scope form, which never fails. The product's form stays open with its text until the room accepts it, as `RescopeForm` does today, and a refused mark moves nothing.
- The walker, which marks the selected post. It stands for no player.

## Where the ticket differs from the lab

- The empty state says "from the dock" in the lab. The product keeps today's words, "Nothing to review: no actions were pasted at setup.", and never says "dock".
- In the lab a first mark moves on at once. In the product it moves on once the room has accepted the mark.
- Last retro's owner and due are `ownerHint` and `due` in the product, and a re-scoped post shows the new ones.
- T91 later adds kind, age and "Did it work?" to a post. The detail leaves room; nothing is built for it here.
